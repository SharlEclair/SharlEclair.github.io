/**
 * Shaders of the switchyard. All lights are analytic: the pulse is a capsule, the signal a point, the mist a closed-form integral.
 * Mist is smooth, so MIST_FRAG solves it once at quarter resolution for the ground plane and the sky; only things that stand up
 * out of the ground solve it per pixel.
 */
export const COMMON = /* glsl */ `
precision highp float;
uniform sampler2D uNoise;
uniform vec3 uPulseA, uPulseB, uPulseC;   // capsule ends, colour * strength
uniform vec3 uSigP, uSigC;                // lit lamp
uniform vec3 uFogCol, uFogTop, uAmb, uAmbLow, uKeyD, uKeyC;
uniform vec4 uFog;                        // density, scale height, glow gain, horizon spread
uniform vec3 uGlow;                       // signal gain, falloff, pulse gain
uniform float uPaper, uTime;

vec3 skyAt(vec3 rd) {
  float up = max(rd.y, 0.0);
  float side = 1.0 - smoothstep(0.1, 1.15, abs(rd.x / max(-rd.z, 0.2) - 0.12));
  vec3 lit = mix(uFogTop, uFogCol, exp(-up * uFog.w) * mix(0.35, 1.0, side));
  return mix(lit, uFogCol, uPaper);
}

vec3 pulseNear(vec3 P) {
  vec3 ab = uPulseB - uPulseA;
  return uPulseA + ab * clamp(dot(P - uPulseA, ab) / dot(ab, ab), 0.0, 1.0);
}

float pow2(float x) { return x * x; }
float pow5(float x) { float y = x * x; return y * y * x; }

float ggx(float nh, float nl, float nv, float a) {
  float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (3.1416 * d * d) * 0.5 / (mix(2.0 * nl * nv, nl + nv, a) + 1e-3);
}

vec3 shade(vec3 P, vec3 N, vec3 V, vec3 q, vec3 lightCol, vec3 alb, vec3 f0, float rough) {
  vec3 L = q - P; float d2 = dot(L, L) + 0.02; L /= sqrt(d2);
  float nl = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float s = ggx(max(dot(N, H), 0.0), nl, max(dot(N, V), 0.02), rough * rough);
  vec3 F = f0 + (1.0 - f0) * pow5(1.0 - max(dot(H, V), 0.0));
  return lightCol * (nl / d2) * (alb * 0.3183 + min(s, 40.0) * F);
}

// Lamps throw their light down the track, toward the viewer
vec3 signalAt(vec3 P) { vec3 d = normalize(P - uSigP); float f = max(d.z, 0.0); return uSigC * (0.12 + 0.88 * f * f); }

// Mirror image of a lamp in a wet surface: pulled long toward the viewer, narrow across
float streak(vec3 P, vec3 R, vec3 q, float wide) {
  vec3 v = P - q; float b = dot(R, v); vec3 d = v - R * b;
  return smoothstep(0.0, 1.0, -b) / (d.x * d.x + dot(d.yz, d.yz) * 0.05 + wide);
}

// Far floodlight behind the yard, raking toward the lens
vec3 key(vec3 N, vec3 V, vec3 dif, vec3 f0, float rough) {
  float nl = max(dot(N, uKeyD), 0.0);
  return uKeyC * nl * (dif + min(ggx(max(dot(N, normalize(uKeyD + V)), 0.0), nl, max(dot(N, V), 0.05), rough * rough), 12.0) * f0);
}

// Light scattered toward the eye along the ray, integral of 1 / r^2, with a rational arctangent and a softer far tail
float inscatter(vec3 ro, vec3 rd, float t, vec3 q, float core) {
  vec3 v = ro - q; float b = dot(rd, v), h2 = max(dot(v, v) - b * b, 0.0), h = sqrt(h2 + core);
  vec2 x = vec2(t + b, b) / h; x = 1.5708 * x / (0.62 + abs(x));
  return (x.x - x.y) / (h * (1.0 + h2 * uGlow.y));
}

// rgb = light scattered toward the eye between it and a point t metres down the ray, a = what survives of the surface behind
vec4 mistAt(vec3 rd, float t) {
  vec3 ro = cameraPosition;
  float k = rd.y / uFog.y; k = abs(k) < 1e-4 ? 1e-4 : k;
  float T = exp(-uFog.x * exp(-ro.y / uFog.y) * (1.0 - exp(-clamp(t * k, -30.0, 30.0))) / k);
  // the point of the pulse nearest to the view ray stands in for its whole length
  vec3 ab = uPulseB - uPulseA, w = ro - uPulseA;
  float b = dot(rd, ab), c = dot(ab, ab), d = dot(rd, w), e = dot(ab, w);
  vec3 q = uPulseA + ab * clamp((e - b * d) / max(c - b * b, 1e-3), 0.0, 1.0);
  float n = texture2D(uNoise, rd.xy / max(-rd.z, 0.2) * vec2(0.5, 1.3) + ro.xz * vec2(0.02, 0.006) + vec2(-uTime * 0.0011, uTime * 0.0006)).r;
  vec3 gp = uPulseC * uGlow.z * inscatter(ro, rd, t, q, 0.02) / (1.0 + dot(ro - q, ro - q) * 0.0009);
  vec3 gs = uSigC * uGlow.x * inscatter(ro, rd, t, uSigP, 0.09);
  vec3 glow = (gp + gs) * uFog.z * (0.6 + 0.8 * n);
  float g = max(glow.r, max(glow.g, glow.b)), cover = 1.0 - exp(-g);
  vec4 night = vec4(skyAt(rd) * (0.75 + 0.5 * n) * (1.0 - T) + glow, T);
  vec4 day = vec4(uFogCol * (1.0 - T) * (1.0 - cover) + glow / max(g, 1e-4) * cover, T * (1.0 - cover)); // on paper a glow is a tint
  return mix(night, day, uPaper);
}
`

const READ = /* glsl */ `
uniform sampler2D uMist; uniform vec2 uRes;
uniform float uCopy;
float clearOfCopy() { return mix(1.0, smoothstep(0.34, 0.56, gl_FragCoord.x * uRes.x), uCopy); } // keeps the signal's spill out from under the copy column
vec3 lowMist(vec3 col) { vec4 m = texture2D(uMist, gl_FragCoord.xy * uRes); return col * m.a + m.rgb; }
vec3 fullMist(vec3 col, vec3 P) { vec3 r = P - cameraPosition; float t = length(r); vec4 m = mistAt(r / t, t); return col * m.a + m.rgb; }
`

export const SOLID_VERT = /* glsl */ `
attribute vec3 color; attribute vec4 aM;
uniform vec3 uTrk[4]; uniform float uSlide;
varying vec3 vP, vN, vC; varying vec4 vM; varying vec2 vS; varying float vL;
void main() {
  vec3 p = position; p.x += uSlide * aM.z;
  vP = p; vN = normal; vC = color; vM = aM; vS = vec2(0.0, 0.0); vL = 1.0;
  if (aM.w < 3.5) { vec3 k = aM.w < 0.5 ? uTrk[0] : aM.w < 1.5 ? uTrk[1] : aM.w < 2.5 ? uTrk[2] : uTrk[3]; vS = vec2(-p.z - k.x, k.y); vL = k.z; }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

export const SOLID_FRAG = /* glsl */ `${COMMON}${READ}
uniform float uWet; uniform vec3 uHot, uTrace, uGlint, uSolid; // uSolid = albedo gain, reflection gain, reflection gain of polished steel
varying vec3 vP, vN, vC; varying vec4 vM; varying vec2 vS; varying float vL;
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN);
  vec4 g = texture2D(uNoise, vec2(vP.x * 0.23 + vP.y * 0.7, vP.z * 0.9 + vP.y * 0.31));
  float dist = length(cameraPosition - vP), side = abs(N.x);
  bool head = vM.y > 0.95;
  // Wheels polish only a strip down the middle of a rail head; it widens with distance so it never thins below a pixel
  float band = head ? smoothstep(0.27 + dist * 0.006, 0.12, side) : 0.0;
  float metal = head ? band : vM.y, rough = clamp((head ? mix(0.6, 0.17, band) : vM.x) + (g.b - 0.5) * 0.24, 0.1, 1.0);
  vec3 body = mix(vC, vec3(dot(vC, vec3(0.4, 0.4, 0.2))), uPaper * 0.75); // dawn turns rust to graphite
  vec3 alb = (head ? mix(vec3(0.075, 0.05, 0.038), vC, band) : body) * uSolid.x * (0.55 + 0.9 * g.a), f0 = mix(vec3(0.035), vC * (0.75 + 0.5 * g.a), metal);
  vec3 dif = alb * (1.0 - metal);
  vec3 col = dif * mix(uAmbLow, uAmb, 0.5 + 0.5 * N.y);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  float fr = pow5(1.0 - max(dot(N, V), 0.0)), fr2 = 0.25 + fr;
  // Polished heads pick up the yard lights that sit low over the horizon
  float az = R.x / max(-R.z, 0.1);
  vec3 floods = vec3(0.5, 0.72, 1.0) * (exp(-pow2((az + 0.2) * 9.0)) + 0.8 * exp(-pow2((az - 0.23) * 12.0))) * exp(-R.y * 7.0) * 0.05 * metal * (1.0 - uPaper);
  col += (skyAt(R) + floods) * (f0 + (1.0 - f0) * fr * (1.0 - rough)) * mix(uSolid.y, uSolid.z, metal) * smoothstep(-0.2, 0.5, N.y);
  col += key(N, V, dif, f0, rough);
  vec3 q = pulseNear(vP), dq = q - vP;
  if (dot(dq, dq) < 200.0) col += shade(vP, N, V, q, uPulseC, dif, f0, rough);
  float spill = vP.y < 0.25 ? clearOfCopy() : 1.0;
  col += shade(vP, N, V, uSigP, signalAt(vP) * spill, dif, f0, rough);
  col += (uSigC * spill * streak(vP, R, uSigP, 0.2) + uPulseC * streak(vP, R, q, 0.08)) * max(f0, vec3(0.11)) * fr2 * smoothstep(0.3, 0.9, N.y) * uWet * (1.0 - rough);
  if (vM.w < 3.5) {
    float x = vS.x;
    float hot = x > 0.0 ? exp(-x * x * 9.0) : exp(x * 1.5);
    float trace = x > 0.0 ? 0.0 : exp(x / vL) * (0.6 + 0.8 * g.g);
    // The light sits in the polished strip; the flanks only catch its spill
    float sig = 0.1 + dist * 0.009, line = exp(-side * side / (sig * sig));
    float skin = head ? 0.1 + 0.9 * line : 0.05 * smoothstep(0.03, 0.16, vP.y);
    col = mix(col, uHot * hot + uTrace * trace, clamp((hot + trace) * vS.y * (head ? 0.12 + 0.88 * line : 0.05), 0.0, 1.0) * uPaper);
    col += (uHot * hot + uTrace * trace) * skin * vS.y * (1.0 - uPaper);
  } else if (vM.w < 8.5) col += uGlint;
  gl_FragColor = vec4(vP.y > 0.25 ? fullMist(col, vP) : lowMist(col), 1.0);
}`

export const GROUND_VERT = /* glsl */ `
attribute vec2 aG; varying vec3 vP; varying vec2 vG;
void main() { vP = position; vG = aG; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`

export const GROUND_FRAG = /* glsl */ `${COMMON}${READ}
uniform sampler2D uStone; uniform float uWet; uniform vec3 uTrace, uGround; uniform vec4 uHead; // uGround = albedo tint, uHead = pulse d, trace length, trace gain, reflection gain
varying vec3 vP; varying vec2 vG;
void main() {
  vec3 E = cameraPosition - vP; float dist = length(E); vec3 V = E / dist;
  float fade = exp(-dist * 0.045);
  vec2 uv = vP.xz * 0.66;
  vec4 n = texture2D(uNoise, vP.xz * 0.043);
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  if (dist < 9.0) uv -= V.xz / max(V.y, 0.25) * (texture2DGradEXT(uStone, uv, gx, gy).b - 0.5) * 0.03 * fade; // one parallax step so near stones stand up
  vec4 s = texture2DGradEXT(uStone, uv, gx, gy), s2 = texture2D(uStone, vP.zx * 0.171 + n.rg * 0.12);
  float wet = smoothstep(0.47, 0.58, n.r * 0.75 + (1.0 - vG.y) * 0.3 - s.b * 0.12) * smoothstep(0.55, 0.0, vG.y); // standing water in the low cess
  vec2 bump = (s.rg - 0.5) * 2.0 * (0.25 + 0.75 * fade) + (s2.rg - 0.5) * 0.7 * fade;
  vec3 N = normalize(vec3(bump.x, 0.85 + 0.9 * uPaper, bump.y));
  N = normalize(mix(N, vec3(0.0, 1.0, 0.0) + vec3(n.b - 0.5, 0.0, n.g - 0.5) * 0.03, wet));
  float cave = mix(1.0, smoothstep(0.0, 0.6, s.b), (0.4 + 0.6 * fade) * (1.0 - 0.55 * uPaper));
  vec3 alb = uGround * (0.45 + 0.9 * s.a) * (0.6 + 0.8 * s2.a) * (0.7 + 0.6 * n.g) * cave * mix(1.0, 0.25, wet);
  float rough = mix(mix(0.62, 0.36, s.a * fade), 0.07 + 0.05 * n.b, wet);
  vec3 f0 = vec3(0.03);
  vec3 col = alb * uAmb * cave;
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  float fr = pow5(1.0 - max(dot(N, V), 0.0));
  // The rails stand between the pulse and the outer ballast, so they throw long shadows
  float lat = abs(vG.x);
  float cross = mix(uPulseA.y, vP.y, 0.755 / max(lat, 0.756));
  float lit = lat < 0.755 ? 1.0 : smoothstep(0.1, 0.2, cross);
  vec3 q = pulseNear(vP), dq = q - vP;
  if (dot(dq, dq) < 200.0) col += shade(vP, N, V, q, uPulseC * mix(0.06, 1.0, lit), alb, f0, rough) * mix(cave, 1.0, wet);
  vec3 mirror = skyAt(R) * uHead.w + (uSigC * clearOfCopy() * (1.0 - 0.6 * smoothstep(0.1, 0.9, vG.y)) * streak(vP, R, uSigP, 0.45) + uPulseC * lit * streak(vP, R, q, 0.1)) * uWet;
  col += mirror * (0.03 + 0.97 * fr) * mix(0.15 * cave, 1.0, wet);
  col += key(N, V, alb, f0, max(rough, 0.3)) * mix(cave * cave, 0.3, wet);
  col += shade(vP, N, V, uSigP, signalAt(vP) * clearOfCopy(), alb, f0, rough) * mix(cave, 1.0, wet);
  // Warm light leaking from the rails the pulse has passed
  float x = -vP.z - uHead.x, rail = abs(lat - 0.755);
  col += alb * uTrace * uHead.z * (x > 0.0 ? 0.0 : exp(x / uHead.y)) * exp(-rail * 5.0) * cave;
  gl_FragColor = vec4(lowMist(col), 1.0);
}`

export const SKY_VERT = /* glsl */ `
uniform mat4 uUnproj; varying vec3 vP;
void main() { vec4 w = uUnproj * vec4(position.xy, 1.0, 1.0); vP = w.xyz / w.w; gl_Position = vec4(position.xy, 1.0, 1.0); }`

export const MIST_FRAG = /* glsl */ `${COMMON}
uniform float uRidge;
varying vec3 vP;
void main() {
  vec3 rd = normalize(vP - cameraPosition);
  if (rd.y < -0.0004) { gl_FragColor = mistAt(rd, min((cameraPosition.y + 0.05) / -rd.y, 400.0)); return; }
  float az = rd.x / max(-rd.z, 0.05);
  float roof = floor(texture2D(uNoise, vec2(az * 0.75 + 0.2, 0.77)).g * 7.0) / 7.0;
  float ridge = 0.012 + 0.045 * texture2D(uNoise, vec2(az * 0.32, 0.31)).r + 0.03 * roof; // tree line and sheds, a step darker than the glow behind
  float mass = smoothstep(0.004, -0.004, rd.y - ridge) * smoothstep(-0.005, 0.035, rd.y);  // the foot dissolves in the mist
  vec4 m = mistAt(rd, 260.0);
  vec3 sky = skyAt(rd);
  gl_FragColor = vec4(m.rgb + sky * m.a - sky * uRidge * mass, 0.0);
}`

export const SKY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMist; uniform vec2 uRes;
void main() { gl_FragColor = vec4(texture2D(uMist, gl_FragCoord.xy * uRes).rgb, 1.0); }`

export const LENS_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vP;
void main() { vUv = uv * 2.0 - 1.0; vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`

export const LENS_FRAG = /* glsl */ `${COMMON}${READ}
uniform vec3 uLamp; uniform float uOn;
varying vec2 vUv; varying vec3 vP;
void main() {
  float r = length(vUv);
  float ring = 0.82 + 0.18 * cos(r * 44.0);                       // moulded rings of a railway lens
  float hot = exp(-dot(vUv - vec2(0.0, -0.06), vUv - vec2(0.0, -0.06)) * 3.2);
  vec3 lit = uLamp * ring * (0.35 + 1.6 * hot);
  vec3 off = uLamp * 0.012 + vec3(0.01) * smoothstep(0.35, 0.0, length(vUv - vec2(-0.3, 0.4)));
  vec3 col = mix(off * (1.0 + uPaper * 6.0), lit, uOn) * smoothstep(1.0, 0.94, r);
  gl_FragColor = vec4(fullMist(col, vP), 1.0);
}`

export const LAMPS_VERT = /* glsl */ `
attribute vec4 aL; attribute vec3 aC; // centre x, y, d, size
uniform vec2 uPx; varying vec2 vUv; varying vec3 vC;
void main() {
  vUv = position.xy; vC = aC;
  vec4 c = projectionMatrix * viewMatrix * vec4(aL.xy, -aL.z, 1.0);
  c.xy += position.xy * max(uPx * 5.0 * c.w, vec2(aL.w) * vec2(projectionMatrix[0][0], projectionMatrix[1][1]));
  gl_Position = c;
}`

export const LAMPS_FRAG = /* glsl */ `
precision highp float;
uniform float uGain; varying vec2 vUv; varying vec3 vC;
void main() { float r = length(vUv); float a = exp(-r * r * 26.0) + 0.09 * max(1.0 - r, 0.0) * max(1.0 - r, 0.0); gl_FragColor = vec4(vC * a * uGain, 1.0); }`
