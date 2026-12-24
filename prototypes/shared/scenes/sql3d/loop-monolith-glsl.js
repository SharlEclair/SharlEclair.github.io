/**
 * Shaders of ?sql=loop-monolith. No shadow map and no raymarching: every light is worked out per pixel.
 * slabs(): a ray from the surface to a light is tested against the four slab planes and their round openings.
 * air():   mist, the shaft (chord of a cylinder), the lantern and the ember (closed-form scattering of a point light), all cut at the
 *          depth of the surface, so stone in front of a glow covers it. Dark: light over black. Light: premultiplied alpha over paper.
 */
import { TOP, HALF, THICK, HOLE, TOWERS } from './loop-monolith-geo.js'
const f = (n) => { const s = String(+n.toFixed(4)); return /[.e]/.test(s) ? s : `${s}.0` }
const v3 = (a) => `vec3(${a.map(f).join(', ')})`

export const COMMON = /* glsl */ `
precision highp float;
uniform float uLight, uTime, uOpen, uEmber, uGlow, uStart;
uniform vec3 uLamp, uLampC, uBeamC, uSunC, uSunD, uSkyC, uDownC, uMistC, uEmberC, uRing;
uniform vec4 uBeam, uLevel;
uniform vec2 uFog, uTower;
uniform sampler2D uNoise;
const float HALF = ${f(HALF)};
const float YR = ${f(TOP[2])}, YA = ${f(TOP[3])}, UNDER = ${f(TOP[2] - THICK)};
const vec3 EMBER = vec3(0.0, UNDER - 1.6, 0.0);
const vec3 TA = ${v3([TOWERS[0].x, TOWERS[0].y, TOWERS[0].z])}, TB = ${v3([TOWERS[1].x, TOWERS[1].y, TOWERS[1].z])};

float seg4(float y, vec4 v) { return y > ${f(TOP[0])} ? v.x : y > ${f(TOP[1])} ? v.y : y > YR ? v.z : y > YA - 0.3 ? v.w : 0.0; }
/** The shaft is a little narrower than the openings; under RUN it is only as wide as the aperture lets it be. */
float shaftR(float y) { return y > YR ? 2.35 : clamp(uOpen, 0.05, 2.35); }

/** How much of a light at p + l reaches p. own = the slab p belongs to. */
float slabs(vec3 p, vec3 l, float own, float soft) {
  float lit = 1.0, len = length(l);
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    if (abs(k - own) < 0.5) continue;
    float t = (${f(TOP[0] - THICK / 2)} - 10.0 * k - p.y) / l.y;
    if (t <= 0.0 || t >= 1.0) continue;
    vec2 q = p.xz + l.xz * t;
    float w = 0.04 + t * len * soft, r = i == 0 ? ${f(HOLE[0])} : i == 1 ? ${f(HOLE[1])} : i == 2 ? uOpen : -4.0;
    float inside = smoothstep(w, -w, max(abs(q.x), abs(q.y)) - HALF);
    lit *= 1.0 - inside * smoothstep(-w, w, length(q) - r);
  }
  return lit;
}
/** Light scattered toward the eye by a point light, along the ray up to depth T. */
float halo(vec3 ro, vec3 rd, float T, vec3 L, float core) {
  vec3 o = L - ro; float b = dot(o, rd), d = sqrt(max(dot(o, o) - b * b, 0.0) + core);
  return (atan((T - b) / d) + atan(b / d)) / d;
}
void over(inout vec4 o, vec3 c, float a) { a = clamp(a, 0.0, 1.0); o = vec4(mix(o.rgb, c, a), mix(o.a, 1.0, a)); }

float solid = 1.0; // 0 where there is nothing behind the air (light theme: bare paper)
vec4 air(vec3 col, vec3 ro, vec3 rd, float T) {
  // mist: denser with depth below the stack
  float t0 = min(uStart, T), k = rd.y / 13.0, L = min(T - t0, 90.0);
  float y0 = ro.y + rd.y * t0, dens = uFog.x * exp(clamp(-(y0 + 15.0) / 13.0, -8.0, 4.0));
  float x = clamp(-k * L, -9.0, 9.0);
  float od = dens * L * (abs(x) < 1e-3 ? 1.0 : (exp(x) - 1.0) / x) + uFog.y * L;
  float tr = exp(-od);
  // closest approach of the ray to the shaft axis
  float a = max(dot(rd.xz, rd.xz), 1e-5), tc = -dot(ro.xz, rd.xz) / a, sa = sqrt(a);
  vec3 c = ro + rd * tc; float d = length(c.xz), side = (rd.x * c.z - rd.z * c.x) / sa;
  // lit mist behind and around the stack
  float g = exp(-d * d / 135.0) * (0.8 * smoothstep(-13.0, 22.0, T - tc) + 0.2 * smoothstep(20.0, 130.0, T - tc));
  vec2 drift = vec2(side * 0.012 + uTime * 0.0016, c.y * 0.021 - uTime * 0.0009);
  float veil = 0.12 + 1.75 * smoothstep(0.25, 0.85, texture2D(uNoise, drift).r);
  float tall = smoothstep(-34.0, -8.0, c.y) * smoothstep(40.0, 14.0, c.y);
  // the shaft
  float rb = shaftR(c.y), hc = sqrt(max(rb * rb - d * d, 0.0)) / sa, ta = max(tc - hc, 0.0), tb = min(tc + hc, T);
  float ym = ro.y + rd.y * (ta < tb ? 0.5 * (ta + tb) : tc);
  float amp = seg4(ym, uBeam);
  float streak = 0.35 + 0.8 * texture2D(uNoise, vec2(side * 0.13 + 0.3, ym * 0.007 + uTime * 0.004)).g + 0.55 * (texture2D(uNoise, vec2(side * 0.05 - uTime * 0.003, ym * 0.045 + uTime * 0.006)).r - 0.4);
  float shaft = amp * max(tb - ta, 0.0) * smoothstep(0.0, 0.75, 1.0 - d / rb) * streak + amp * 0.5 * exp(-d * d / 16.0) * smoothstep(-4.0, 4.0, T - max(tc, 0.0));
  float lamp = halo(ro, rd, T, uLamp, 0.05);
  float lampD = length(cross(uLamp - ro, rd));
  lamp *= exp(-lampD * 0.42);
  float ember = uEmber * halo(ro, rd, T, EMBER, 5.0) * smoothstep(9.5, 2.0, length(cross(EMBER - ro, rd) * vec3(0.8, 1.0, 0.8)));
  float towers = uTower.x * halo(ro, rd, T, TA, 0.12) * exp(-length(cross(TA - ro, rd)) * 0.7) + uTower.y * halo(ro, rd, T, TB, 0.12) * exp(-length(cross(TB - ro, rd)) * 0.7);
  if (uLight < 0.5) {
    vec3 o = col * tr + uMistC * uGlow * (g * veil * tall + (1.0 - tr) * exp(-d * d / 260.0) * 0.8);
    o += uBeamC * shaft * 0.062 + uLampC * lamp * 0.0062 + uEmberC * ember * 0.09 + uLampC * towers * 0.0045;
    return vec4(o, 1.0);
  }
  vec4 o = vec4(col * tr, tr) * solid;
  over(o, uMistC, uGlow * g * veil * tall);
  over(o, uEmberC, ember * 0.42);
  over(o, uBeamC, (1.0 - exp(-shaft * 0.24)) * (1.0 - 0.75 * exp(-lampD * lampD * 0.7))); // clears around the lantern, or it would be lost
  over(o, uLampC * 0.09, 1.0 - exp(-(lamp * 0.26 + towers * 0.12)));
  return o;
}
`

export const VERT = /* glsl */ `
attribute vec2 aTag; varying vec3 vP, vN; varying vec2 vTag;
void main() {
  #ifdef USE_INSTANCING
  mat4 m = modelMatrix * instanceMatrix;
  #else
  mat4 m = modelMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  vP = w.xyz; vN = mat3(m) * normal; vTag = aTag;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

export const STONE = /* glsl */ `
uniform sampler2D uText; uniform vec3 uStone, uDark, uFigure;
varying vec3 vP, vN; varying vec2 vTag;
float h1(float n) { return fract(sin(n * 91.7) * 4375.85); }
void main() {
  vec3 p = vP, ray = p - cameraPosition; float T = length(ray); vec3 rd = ray / T;
  vec3 n = normalize(vN); if (dot(n, rd) > 0.0) n = -n;
  float own = floor(vTag.x + 0.5), kind = floor(vTag.y + 0.5);
  vec3 emit = vec3(0.0), alb = uStone; float gloss = 0.0, cut = 0.0, carve = 1.0, soot = 1.0;

  if (kind < 0.5) {
    // board-marked concrete on upright faces, large pavers on flat ones
    float up = step(0.6, abs(n.y));
    vec2 q = up > 0.5 ? p.xz : vec2(abs(n.x) > abs(n.z) ? p.z + 40.0 : p.x, p.y);
    vec4 big = texture2D(uNoise, q * 0.047), mid = texture2D(uNoise, q * vec2(0.19, 0.23) + 0.37);
    float bw = 0.18, b = q.y / bw, id = floor(b), fb = fwidth(b);
    float grain = texture2D(uNoise, vec2(q.x * 0.035 + h1(id) * 7.0, q.y * 0.9)).a;
    float seam = (1.0 - smoothstep(0.05, 0.05 + fb * 1.2, 0.5 - abs(fract(b) - 0.5))) * smoothstep(0.7, 0.25, fb);
    vec2 cell = q / (up > 0.5 ? 1.0625 : 2.125), fc = fwidth(cell), e = 0.5 - abs(fract(cell) - 0.5);
    vec2 jl = (1.0 - smoothstep(vec2(0.008), vec2(0.008) + fc * 1.3, e)) * clamp(0.022 / fc, 0.25, 1.0);
    float rain = smoothstep(0.5, 0.72, texture2D(uNoise, vec2(q.y * 0.02 + 0.2, q.x * 0.021)).a);
    float wall = 0.76 + 0.13 * (h1(id + 3.0) - 0.5) + 0.2 * (grain - 0.5) + 0.95 * (big.r - 0.5) + 0.4 * (mid.r - 0.5) + 0.1 * (h1(floor(q.x / 2.125) + 5.0) - 0.5) - 0.3 * rain;
    vec2 hole = (fract(q / vec2(1.0625, 0.9) + vec2(0.0, 0.05)) - 0.5) * vec2(1.0625, 0.9);
    float tie = 1.0 - smoothstep(0.035, 0.035 + fwidth(q.x) * 1.2, length(hole));
    float flat_ = 0.72 + 0.85 * (big.r - 0.5) + 0.35 * (mid.g - 0.5) + 0.16 * (h1(dot(floor(cell), vec2(3.1, 7.7))) - 0.5);
    alb *= mix(wall * (1.0 - 0.18 * seam) * (1.0 - 0.6 * jl.x) * (1.0 - 0.4 * tie), flat_ * (1.0 - 0.3 * max(jl.x, jl.y)), up);
    soot = big.r * 1.2 + mid.g * 0.8;
    gloss = up * smoothstep(0.42, 0.62, big.r * 0.7 + mid.r * 0.3) * step(0.0, n.y);
    n = normalize(n + vec3(mid.g - 0.5, 0.0, mid.b - 0.5) * 0.10 * up);
    // level names cut into the front fascia
    if (own >= 0.0 && n.z > 0.8 && p.z > HALF - 0.02 && p.z < HALF + 0.01) {
      float y = p.y - (15.0 - 10.0 * own);
      vec2 tuv = vec2((p.x + HALF) / (2.0 * HALF), 1.0 - (own + clamp(-y / ${f(THICK)}, 0.01, 0.99)) / 4.0);
      cut = texture2D(uText, tuv).r;
      float shade = texture2D(uText, tuv + vec2(-0.0035, 0.018)).r, lip = texture2D(uText, tuv + vec2(0.0, 0.014)).r;
      carve = mix(1.0, 0.45, 1.0 - shade * texture2D(uText, tuv + vec2(0.0, 0.03)).r);
      alb *= mix(1.0 + 1.1 * lip * (1.0 - cut), mix(0.5, 0.08, shade), cut);
    }
  } else if (kind < 1.5) { alb = uDark; gloss = 0.4; }
  else if (kind < 2.5) emit = uLampC * uTower.x * 0.16;
  else if (kind < 3.5) emit = uLampC * uTower.y * 0.16;
  else if (kind < 4.5) emit = uLampC * 0.42;
  else if (kind < 5.5) { alb = uDark * 2.0; emit = uBeamC * uRing.z; }
  else alb = uFigure;

  // daylight from the mist, less of it deep under the slab above
  float edge = HALF - max(abs(p.x), abs(p.z)), under = own > 0.5 ? mix(0.3, 1.0, smoothstep(7.5, -0.5, edge)) : 1.0;
  float ao = n.y > 0.5 ? under : 1.0;
  if (own >= 0.0 && kind < 0.5) ao *= mix(1.0, 0.6, smoothstep(0.0, -${f(THICK)}, p.y - (15.0 - 10.0 * own)));
  vec3 E = mix(uDownC, uSkyC, n.y * 0.5 + 0.5) * ao;
  vec3 po = p + n * 0.06;
  float ns = dot(n, uSunD);
  if (ns > 0.0) E += uSunC * ns * slabs(po, uSunD * 90.0, own, mix(0.09, 0.012, uLight));

  // the lantern
  vec3 l = uLamp - p; float d2 = dot(l, l), nl = dot(n, l) / sqrt(d2);
  float vis = nl > -0.15 && kind != 4.0 ? slabs(po, l, own, 0.02) : 0.0;
  E += uLampC * vis * max(nl * 0.87 + 0.13, 0.0) / (d2 + 1.6);

  // the shaft: where it lands, and the lit column seen from the side
  float rho = length(p.xz);
  float land = seg4(p.y + 0.3, uBeam) * smoothstep(0.12, -0.12, rho - shaftR(p.y + 0.4)) * max(n.y, 0.0);
  E += uBeamC * land * 2.1;
  vec3 ax = normalize(vec3(-p.x, rho * 0.6 + 0.5, -p.z));
  E += uBeamC * seg4(p.y + 0.6, uBeam) * max(dot(n, ax), 0.0) * mix(2.4, 1.0, uLight) / (1.0 + rho * rho * 0.085);
  float below = seg4(p.y - 2.2, uBeam);
  if (n.y < -0.5) E += uBeamC * below * 0.5 / (1.0 + rho * rho * 0.05);

  // ember under RUN: on the floor below, on the underside, and through the seams of the petals
  if (uEmber > 0.001) {
    vec3 m = EMBER - p; float m2 = dot(m, m);
    if (own != 2.0 || n.y < -0.3) E += uEmberC * uEmber * max(dot(n, m) / sqrt(m2), 0.0) * 9.0 / (m2 + 3.0);
    if (own == 2.0 && kind < 0.5) emit += uEmberC * uEmber * mix(0.085, 0.5, uLight) * pow(smoothstep(YR - 0.2, UNDER - 0.3, p.y), 2.4) * soot * soot * step(abs(n.y), 0.8);
  }
  // ring and towers
  float rr = (rho - uRing.x);
  if (own == 1.0) E += uBeamC * uRing.z * 0.5 * exp(-rr * rr * 7.0) * max(n.y, 0.0);
  if (uTower.x + uTower.y > 0.001 && p.x > 7.0) {
    vec3 a = TA - p, b = TB - p; float a2 = dot(a, a), b2 = dot(b, b);
    E += uLampC * 0.34 * (uTower.x * max(dot(n, a) / sqrt(a2) + 0.1, 0.0) / (a2 + 0.7) + uTower.y * max(dot(n, b) / sqrt(b2) + 0.1, 0.0) / (b2 + 0.7));
  }

  vec3 col = alb * E;
  // damp stone: the lantern and the shaft drawn out as reflections
  if (gloss > 0.01) {
    vec3 r = reflect(rd, n), hv = normalize(normalize(l) - rd);
    float fr = 0.04 + 0.5 * pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    col += uLampC * vis * gloss * fr * pow(max(dot(n, hv), 0.0), 90.0) * 5.0 / (d2 * 0.25 + 1.6);
    float ra = max(dot(r.xz, r.xz), 1e-4), tc = -dot(p.xz, r.xz) / ra;
    vec3 c = p + r * tc; float cd = length(c.xz);
    if (tc > 0.0) col += uBeamC * seg4(c.y, uBeam) * gloss * fr * exp(-cd * cd * 0.22) * 0.9 * step(c.y - p.y, 8.0);
  }
  // letters take a little of the light their level is given
  if (cut > 0.0) {
    float lv = own < 0.5 ? uLevel.x : own < 1.5 ? uLevel.y : own < 2.5 ? uLevel.z : uLevel.w;
    vec3 tint = own == 2.0 ? mix(uLampC * 0.05, uEmberC, uEmber) : uLampC * 0.05;
    emit += tint * lv * cut * (uLight < 0.5 ? 0.24 : own == 2.0 ? 0.9 : 0.0) * carve;
    if (uLight < 0.5) emit += vec3(0.15, 0.172, 0.2) * (1.0 - 0.7 * min(lv, 1.0)) * cut * carve; // unlit levels stay readable
  }
  col += emit;
  if (uLight > 0.5 && p.y < -16.9) { // feet of towers and stairs dissolve into the ground mist (and into the shadow lying there)
    float k = smoothstep(-20.2, -16.9, p.y), s = 0.36 * (1.0 - slabs(p, uSunD * 120.0, -1.0, 0.06)) * smoothstep(46.0, 10.0, length(p.xz - vec2(8.0, -3.0)));
    col = mix(uMistC * 0.5, col, k); solid = mix(s, 1.0, k);
  }
  gl_FragColor = air(col, cameraPosition, rd, T);
}`

export const SKY = /* glsl */ `
varying vec3 vP, vN; varying vec2 vTag;
void main() {
  vec3 rd = normalize(vP - cameraPosition);
  solid = 0.0;
  gl_FragColor = air(vec3(0.0), cameraPosition, rd, 400.0);
}`

/** Still water: the mirrored ray meets the underside of RUN, or goes up its opening into the shaft. */
export const WATER = /* glsl */ `
uniform vec2 uRipple; uniform vec3 uStone;
varying vec3 vP, vN; varying vec2 vTag;
void main() {
  vec3 p = vP, ray = p - cameraPosition; float T = length(ray); vec3 rd = ray / T;
  float rho = length(p.xz);
  vec2 dir = p.xz / max(rho, 0.05);
  float w = uRipple.x - rho, wave = uRipple.y * sin(w * 9.0) * exp(-w * w * 0.9);
  vec2 idle = (texture2D(uNoise, p.xz * 0.09 + uTime * 0.004).rg - 0.5) * 0.006;
  vec3 n = normalize(vec3(dir.x * wave + idle.x, 1.0, dir.y * wave + idle.y)), r = reflect(rd, n);
  float fr = 0.3 + 0.7 * pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  float th = (UNDER - p.y) / max(r.y, 0.02); vec2 q = p.xz + r.xz * th;
  float inside = step(max(abs(q.x), abs(q.y)), HALF) * step(uOpen, length(q));
  vec3 lq = uLamp - vec3(q.x, UNDER, q.y);
  vec3 roof = uStone * (uDownC + uLampC * max(-lq.y, 0.0) / (pow(dot(lq, lq), 1.5) + 2.0) + uEmberC * uEmber * 0.5 + uBeamC * uBeam.w * 0.3 / (1.0 + dot(q, q) * 0.05));
  vec4 m = air(roof * inside, p, r, inside > 0.5 ? th : 60.0);
  // the lantern itself in the mirror
  vec3 o = uLamp - p; float b = dot(o, r); vec3 mm = o - r * b;
  float body = smoothstep(0.22, 0.15, length(mm.xz)) * smoothstep(0.33, 0.27, abs(mm.y));
  vec3 mir = uLight > 0.5 ? mix(uSkyC * 0.5, m.rgb / max(m.a, 0.02), m.a) : m.rgb;
  // still water keeps the bright column and drops the haze around it
  if (uLight < 0.5) mir *= mix(0.55, 1.9, smoothstep(0.02, 0.3, max(mir.r, mir.b)));
  mir += uLampC * step(0.0, b) * (0.4 * body + 0.012 * exp(-dot(mm.xz, mm.xz) * 9.0 - abs(mm.y) * 0.7));
  vec3 l = o / length(o);
  vec3 floor_ = uStone * 0.12 * (uSkyC * 0.4 + uLampC * max(l.y, 0.0) / (dot(o, o) + 2.0) * 0.2);
  // a bright waterline where the pool meets the stone
  vec3 line = (uSkyC * 1.6 + uBeamC * uBeam.w * 0.22 + uLampC * 0.35 / (dot(o, o) + 4.0) + uEmberC * uEmber * 0.12) * smoothstep(0.10, 0.03, abs(rho - 4.2)) * (1.0 - 0.6 * uLight);
  gl_FragColor = air(mix(floor_, mir, fr) + line, cameraPosition, rd, T);
}`

/** Light theme only: the long soft shadow of the stack on the paper. */
export const GROUND = /* glsl */ `
varying vec3 vP, vN; varying vec2 vTag;
void main() {
  vec3 ray = vP - cameraPosition; float T = length(ray);
  float s = 1.0 - slabs(vP, uSunD * 120.0, -1.0, 0.06);
  solid = s * 0.36 * smoothstep(46.0, 10.0, length(vP.xz - vec2(8.0, -3.0)));
  gl_FragColor = air(uMistC * 0.5, cameraPosition, ray / T, T);
}`
