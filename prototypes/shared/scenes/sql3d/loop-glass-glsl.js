/**
 * Glass of ?sql=loop-glass. A slab is a bevelled box; its fragment shader refracts the view ray at the surface and follows it
 * through the block analytically: one internal bounce (the bright bands near the edges), absorption along the path, the closed form
 * integral of the ingot's light in the glass, two engraved layers at different depths, the fracture, and the ingot itself, seen
 * refracted. No transmission pass: what lies behind shows through by premultiplied blending, slabs drawn from the bottom up.
 */
const SKY = /* glsl */ `
uniform vec3 uBoxC[4]; uniform vec3 uBoxU[4]; uniform vec3 uBoxX[4]; uniform vec4 uBoxS[4]; uniform vec3 uBoxK[4]; uniform vec3 uSkyT; uniform vec3 uSkyB;
// blur: how far the direction turns within one pixel; the softboxes widen and dim by it, so thin bevels never sparkle
vec3 sky(vec3 d, float blur) {
  vec3 c = mix(uSkyB, uSkyT, smoothstep(-0.5, 0.7, d.y));
  for (int i = 0; i < 4; i++) {
    float z = dot(d, uBoxC[i]);
    vec2 q = abs(vec2(dot(d, uBoxX[i]), dot(d, uBoxU[i]))) / max(z, 0.02);
    vec2 h = uBoxS[i].xy, s = uBoxS[i].zw + blur, m = smoothstep(h + s, h - s, q), k = min(vec2(1.0), (h + uBoxS[i].zw) / (h + s));
    c += uBoxK[i] * (m.x * m.y * k.x * k.y * step(0.0, z));
  }
  return c;
}`

const INGOT = /* glsl */ `
uniform vec3 uL; uniform mat3 uQ; uniform vec3 uS; uniform vec3 uPc;
// facets of the ingot: hot, but the planes stay readable, and the arrises are the brightest part
vec3 facet(vec3 q, vec3 n) {
  vec3 e = abs(q) / uS * (1.0 - abs(n));
  float edge = smoothstep(0.7, 1.0, max(e.x, max(e.y, e.z)));
  return uPc * (dot(abs(n), vec3(0.2, 0.95, 0.42)) + 1.0 * edge);
}`

const VERT = /* glsl */ `
varying vec3 vP; varying vec3 vN;
void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const FRAG = /* glsl */ `
#define ETA 0.68
#define TIR 0.4624
varying vec3 vP; varying vec3 vN;
uniform vec3 uC; uniform vec3 uB; uniform vec3 uLc; uniform float uPon; uniform vec2 uGap; uniform float uPx;
uniform vec3 uSig; uniform vec3 uBody; uniform vec3 uRim; uniform float uEng; uniform vec3 uLit; uniform float uSpread;
uniform vec4 uCrk; uniform vec3 uEmber; uniform vec3 uHeal; uniform vec2 uHub;
uniform float uRow; uniform vec3 uName; uniform float uPaper;
uniform sampler2D tEng; uniform sampler2D tCrk; uniform sampler2D tName;
${SKY}
${INGOT}
float sq(float x) { return x * x; }
// light of a point at m = o - light, integrated along t = 0..T
float pool(vec3 m, vec3 d, float T, float soft) {
  float b = dot(m, d), h2 = max(dot(m, m) - b * b, 0.0) + soft, h = inversesqrt(h2);
  return (atan((T + b) * h) - atan(b * h)) * h / (1.0 + 3.5 * h2);
}
vec4 ingot(vec3 o, vec3 d, float T) {
  vec3 p = uQ * o, r = uQ * d; r += (1.0 - step(1e-4, abs(r))) * 1e-4;
  vec3 m = 1.0 / r, k = abs(m) * uS, a = -m * p - k, b = -m * p + k;
  float n = max(max(a.x, a.y), a.z), f = min(min(b.x, b.y), b.z);
  if (n > f || f < 0.0 || n > T) return vec4(0.0);
  vec3 nn = step(vec3(n - 1e-5), a);
  return vec4(facet(p + r * n, nn), smoothstep(0.0, uPx * 2.5, f - n) * uPon);
}
vec3 leave(vec3 o, vec3 d) { return (sign(d) * uB - o) / d; }
vec4 crack(vec3 p, vec2 gx, vec2 gy) {
  vec4 s = textureGrad(tCrk, p.xz / (2.0 * uB.xz) + 0.5, gx, gy);
  float at = s.g / max(s.r, 0.04), on = smoothstep(uCrk.x, uCrk.x - 0.05, at) * smoothstep(0.02, 0.3, s.r);
  return vec4(on, at, smoothstep(0.1, 0.0, abs(at - uCrk.x)) * on, s.r);
}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - uC - vP), L = uL - uC;
  float turn = length(fwidth(N)) * 1.1; N = normalize(N - V * min(dot(N, V) - 0.02, 0.0));
  float nv = clamp(dot(N, V), 0.0, 1.0), wall = 1.0 - smoothstep(0.3, 0.75, abs(N.y)), F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);

  // ---- what the polished surface mirrors
  vec3 R = reflect(-V, N), refl = sky(R, turn * 0.55);
  if (R.y > 0.02 && uGap.x > 0.0) {
    float tu = (uB.y + uGap.x - vP.y) / R.y; vec3 q = vP + R * tu;
    vec2 e = smoothstep(uB.xz + 0.2, uB.xz - 0.2, abs(q.xz)); float c = e.x * e.y; // the underside of the slab above
    refl = mix(refl, uSkyB * 0.5 + uLc * 0.02 / (0.03 + dot(q - L, q - L)), c);
  }
  bool near = uPon > 0.0 && uB.x > 0.5 && abs(L.y) < uB.y + 0.8; // the ingot can be in, on or just under this slab
  vec4 im = near ? ingot(vP - L, R, 3.0) : vec4(0.0);
  im.a *= smoothstep(0.42, 0.2, L.y - uB.y); // only once it is close, or the front edge cuts the image in half
  refl = mix(refl, im.rgb * 0.8, im.a);

  // ---- into the glass
  vec3 d = refract(-V, N, ETA); d += (1.0 - step(1e-4, abs(d))) * 1e-4;
  vec3 o = clamp(vP, -uB * 0.9995, uB * 0.9995);
  vec3 w = leave(o, d);
  float ts = min(w.x, w.z), t1 = min(ts, w.y), px = uPx * 1.3;
  float sw = max(px, fwidth(ts - w.y)), side = smoothstep(sw, -sw, ts - w.y);                    // 1: the ray ends on a side wall
  float out1 = smoothstep(TIR + 0.02, TIR - 0.02, 1.0 - d.y * d.y) * (1.0 - side); // leaves through the bottom
  vec3 e1 = o + d * t1, d2 = ts < w.y ? (w.x < w.z ? vec3(-d.x, d.yz) : vec3(d.xy, -d.z)) : vec3(d.x, -d.y, d.z);
  vec3 o2 = clamp(e1, -uB * 0.9995, uB * 0.9995), w2 = leave(o2, d2);
  float t2 = min(min(w2.x, w2.z), w2.y), in2 = 1.0 - out1;
  vec3 a1 = exp(-uSig * t1), a2 = a1 * exp(-uSig * t2);

  // ---- light carried by the glass
  vec3 glow = uLc * (pool(o - L, d, t1, 0.006) + in2 * 0.8 * pool(o2 - L, d2, t2, 0.012) * a1) * 0.075 * min(1.0, uB.x * 1.6);
  vec3 mid = o + d * min(ts, mix(t1, ts, wall)) * 0.5; float rr = length((mid.xz - uHub) * vec2(0.75, 1.0));
  float whole = smoothstep(uSpread, uSpread * 0.35, rr);
  float up = vP.y / uB.y, pipe = mix(1.0, 0.45 + 0.35 * up * up + 0.5 * exp(-sq((up + 0.35) * 2.2)), wall);
  glow += uLit * whole * min(t1 + 0.6 * in2 * t2, 0.9) * (uB.x < 0.5 ? 0.22 + 4.5 * exp(-rr * rr * 700.0) : (0.075 + 0.08 * exp(-rr * rr * 1.3)) * (1.0 + 4.0 * uPaper) * pipe * (1.0 - 0.3 * wall));

  // ---- engraving, two layers
  vec2 yy = vec2(0.02, -0.55) * uB.y, tp = (yy - o.y) / d.y;
  vec3 p1 = o + d * tp.x, p2 = o + d * tp.y;
  vec3 s1 = texture2D(tEng, p1.xz / (2.0 * uB.xz) + 0.5).rgb, s2 = texture2D(tEng, p2.xz / (2.0 * uB.xz) + 0.5).rgb;
  float graze = smoothstep(0.12, 0.5, abs(d.y));
  float i1 = step(0.0, tp.x) * step(tp.x, t1) * graze, i2 = step(0.0, tp.y) * step(tp.y, t1) * graze;
  vec3 near1 = uLc / (0.05 + 1.6 * dot(p1 - L, p1 - L) + 5.0 * sq(dot(p1 - L, p1 - L)));
  vec3 near2 = uLc / (0.05 + 1.6 * dot(p2 - L, p2 - L) + 5.0 * sq(dot(p2 - L, p2 - L)));
  float flat1 = smoothstep(0.93, 0.99, max(abs(N.y), max(abs(N.x), abs(N.z)))), k1 = s1.r * i1 * flat1, k2 = s2.g * i2 * flat1, k3 = s1.b * i1 * flat1, thru = 1.0 - 0.6 * wall, core = exp(-rr * rr * 1.6);
  vec3 lineLit = (k1 * (near1 * 0.17 + uLit * whole * (0.5 + 2.2 * core)) + k2 * (near2 * 0.14 + uLit * whole * (0.35 + 1.4 * core)) + k3 * (near1 * 0.16 + uLit * whole)) * a1 * thru;
  vec3 line = uRim * uEng * (k1 + 0.7 * k2 + 0.8 * k3) * a1 * thru + lineLit;

  // ---- the arrises on the far side, seen through the body
  float wa = clamp(fwidth(ts - w.y) * 0.85, 0.01, 0.2), wb = clamp(fwidth(w.x - w.z) * 0.85, 0.01, 0.2); // at least a pixel wide on screen
  float ed = exp(-sq((ts - w.y) / wa)) + 0.7 * exp(-sq((w.x - w.z) / wb)) * step(ts, w.y);
  ed *= smoothstep(0.02, 0.12, t1) * 0.8;
  vec3 de = e1 - L;
  vec3 arris = ed * (uRim * (0.5 + 0.5 * sin(e1.x * 0.9 - e1.z * 1.3 + 1.0)) + uLc * 0.05 / (0.12 + dot(de, de)) + uLit * 0.4) * a1 * (1.0 - 0.9 * wall);

  // ---- beyond the glass
  // the inner bands must stay lighter than the top or the block reads as a tray
  // through the front edge the light has bounced many times between top and bottom: follow it straight to the far side
  vec3 far = exp(-uSig * ts), beyond = sky(wall > 0.5 ? d : d2, turn + mix(0.35, 0.1, uPaper) * wall);
  vec3 back = mix((beyond * a2 + uBody * 1.5 + uRim * 0.09 * (0.5 + 0.5 * up)) * in2, beyond * far + uBody * (mix(1.25, 0.7, uPaper) + up * up) * (1.0 - far), wall);
  vec3 col = back + uBody * (1.0 - a1) * out1 + mix(glow + line + arris, vec3(0.0), uPaper);
  float alpha = 1.0 - out1 * dot(a1, vec3(0.3333));
  if (uPaper > 0.5) { // on paper: the engraving is ink, and light has to be laid over it, added light alone would vanish
    float ink = clamp((k1 + 0.6 * k2 + 0.5 * k3) * uEng * thru + ed * 0.55 * (1.0 - 0.9 * wall), 0.0, 0.9);
    col = mix(col, uRim, ink); alpha = mix(alpha, 1.0, ink);
    vec3 li = glow * 1.3 + lineLit; float g = max(li.r, max(li.g, li.b)), ga = 1.0 - exp(-g * 1.8);
    col = mix(col, li / max(g, 1e-3) * (0.75 + 1.0 * ga * ga), ga); alpha = mix(alpha, 1.0, ga);
  }

  // ---- the fracture: a crisp line at the surface and its sheets sinking into the block
  vec2 gx = dFdx(p1.xz) / (2.0 * uB.xz), gy = dFdy(p1.xz) / (2.0 * uB.xz);
  if (uCrk.x > 0.0) {
    vec3 em = vec3(0.0); float ca = 0.0;
    for (int i = 0; i < 4; i++) {
      if (N.y < 0.6) break;
      float fi = float(i), t = (uB.y * (0.96 - fi * 0.42) - o.y) / d.y;
      vec3 q = o + d * t; vec4 c = crack(q, gx, gy);
      float in1 = step(-0.02, t) * step(t, t1) * (1.0 - smoothstep(0.25, 0.75, c.y + fi * 0.16)) * step(abs(q.x), uB.x) * step(abs(q.z), uB.z);
      if (i == 0) in1 = step(-0.02, t) * step(t, t1);
      float k = c.x * in1 * (i == 0 ? 1.0 : 0.34 - 0.06 * fi) * graze;
      em += k * (uEmber * (0.55 + 2.2 * exp(-c.y * 7.0) * (1.0 - uPaper)) * uCrk.y + uHeal * c.z * 1.6 * uCrk.z + mix(uRim * 0.8, uHeal * 1.6, uPaper) * uCrk.w);
      ca += k * max(uCrk.y, uCrk.z);
    }
    vec3 hub = vec3(uHub.x, uB.y * 0.7, uHub.y);
    em += uEmber * uCrk.y * pool(o - hub, d, t1, 0.05) * 0.055 * smoothstep(0.0, 0.3, uCrk.x);
    ca = clamp(ca * mix(1.0, 1.5, uPaper), 0.0, 1.0);
    col = mix(col + em, mix(col, em / max(ca, 0.05) , ca), uPaper); alpha = max(alpha, ca * mix(0.5, 1.0, uPaper));
  }

  // ---- the ingot inside this slab, or just under it
  if (near) {
  vec4 g1 = ingot(o - L, d, t1), g2 = ingot(o2 - L, d2, t2), g3 = ingot(e1 - L, -V, uGap.y / max(V.y, 0.05));
  g2.a *= in2 * (1.0 - wall);
  col = mix(col, g2.rgb * a1 * 0.7, g2.a * 0.8);
  g3.a *= out1 * step(L.y, -uB.y);
  col = mix(col, g3.rgb * a1, g3.a); col = mix(col, g1.rgb * (0.4 + 0.6 * a1), g1.a);
  alpha = max(alpha, max(g1.a, max(g3.a, g2.a)));
  }

  // ---- the level's name, cut into the front edge
  if (uRow >= 0.0 && N.z > 0.9) {
    vec2 q = vec2((vP.x + uB.x - 0.13) / 2.0, (vP.y + 0.125) / 0.25);
    float ins = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0), r = (3.0 - uRow + clamp(q.y, 0.02, 0.98)) * 0.25;
    float c = texture2D(tName, vec2(q.x, r)).r * ins, s = texture2D(tName, vec2(q.x - 0.0022, r + 0.0045)).r * ins;
    vec3 lit = uName * (0.75 + 0.55 * (1.0 - s)) + uLc * 0.03 / (0.25 + dot(vP - L, vP - L)) + uLit * 0.5;
    col = mix(col, mix(lit, uName * 0.9, uPaper), c * 0.9); alpha = max(alpha, c * 0.9);
  }

  col = mix(col, refl, F * (1.0 - 0.5 * im.a * (1.0 - F)));
  alpha = mix(alpha, 1.0, F * mix(1.0, clamp(refl.g * 0.8, 0.0, 1.0), uPaper));
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}`

const PREMULT = (THREE) => ({ transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })

/** shared: uniforms common to every piece of glass; own: this piece's. */
export const glassMaterial = (THREE, shared, own) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, ...own }, ...PREMULT(THREE) })

export const ingotMaterial = (THREE, shared) => new THREE.ShaderMaterial({
  uniforms: shared, ...PREMULT(THREE),
  vertexShader: `uniform vec3 uS; varying vec3 vP; varying vec3 vN; void main() { vP = position * uS; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position * uS, 1.0); }`,
  fragmentShader: `varying vec3 vP; varying vec3 vN; uniform float uPon; ${INGOT} void main() { gl_FragColor = vec4(facet(vP, abs(vN)) * uPon, uPon); }`,
})

/** The fibre: a dark core between two bright rims. uU: head of the light along it; it leaves a fading wake. */
export const fibreMaterial = (THREE, shared, own) => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...own }, ...PREMULT(THREE),
  vertexShader: 'varying vec3 vW; varying vec3 vN; varying float vU; void main() { vW = position; vN = normal; vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `varying vec3 vW; varying vec3 vN; varying float vU;
uniform vec3 uLc; uniform float uU; uniform float uOn; uniform float uKeep; uniform vec3 uWake; uniform vec3 uLine; uniform float uPaper; uniform vec3 uL;
${SKY}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float nv = clamp(dot(N, V), 0.0, 1.0), rim = pow(1.0 - nv, 1.6), s = uU - vU;
  float head = exp(-pow(s / 0.022, 2.0)) + (s > 0.0 ? 0.55 * exp(-s * 9.0) : exp(s * 60.0) * 0.5);
  vec3 c = uLine * (0.25 + rim) + sky(reflect(-V, N), 0.25) * (0.05 + 0.32 * rim);
  vec3 lit = uLc * head * uOn * (0.35 + 0.65 * nv) * 0.75 + uWake * uKeep * smoothstep(0.0, 0.03, s) * (0.4 + 0.6 * nv);
  float a = mix(0.55 + 0.45 * rim, 0.35 + 0.6 * rim, uPaper);
  a = max(a, clamp(max(lit.r, max(lit.g, lit.b)) * 1.4, 0.0, 1.0));
  gl_FragColor = vec4(c * a + lit, a);
}`,
})

/** Dark theme only: a breath of cool light behind the stack so the smoked glass has something to stand against. */
export const backdropMaterial = (THREE, uniforms) => new THREE.ShaderMaterial({
  uniforms, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 uInk; uniform vec3 uHaze; varying vec2 vQ; void main() { float d = length(vQ * vec2(0.92, 1.0)); gl_FragColor = vec4(uInk + uHaze * pow(max(0.0, 1.0 - d / 4.6), 2.2), 1.0); }',
})

/** Light theme only: what clear glass leaves on a table. Pale grey-green shade with a brighter line where the bevels gather light. */
export const tableMaterial = (THREE, uniforms) => new THREE.ShaderMaterial({
  uniforms, ...PREMULT(THREE), depthWrite: false,
  vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy * vec2(1.0, -1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `uniform vec3 uSize; uniform vec4 uTint; varying vec2 vQ;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  float shade = 0.0, light = 0.0;
  for (int i = 0; i < 4; i++) {
    float h = 0.45 + float(i) * 1.08; vec2 p = vQ - vec2(0.30, -0.26) * h; float s = 0.10 + 0.16 * h;
    p += 0.018 * h * vec2(sin(p.y * 5.0 + h * 3.0), sin(p.x * 4.0 + h * 5.0));
    float d = box(p, uSize.xz - 0.1, 0.1);
    shade += smoothstep(s, -s, d) * (0.27 - 0.055 * float(i));
    light += exp(-pow((d + 0.10 + 0.05 * h) / (0.05 + 0.055 * h), 2.0)) * (0.42 - 0.13 * float(i)) * (0.55 + 0.45 * sin(p.x * 2.3 + p.y * 3.1 + h));
  }
  light = max(light, 0.0);
  float fade = smoothstep(4.6, 2.2, length(vQ)), a = clamp(shade * 0.9, 0.0, 0.6) * fade, l = clamp(light * 0.9, 0.0, 0.8) * fade;
  float g = uTint.a * exp(-dot(vQ - vec2(0.2, 0.2), vQ - vec2(0.2, 0.2)) * 0.9) * 0.4 * fade;
  vec3 c = vec3(0.13, 0.17, 0.145) * a; float al = a;
  c = mix(c, vec3(1.6, 1.58, 1.48), l * 0.6); al = mix(al, 1.0, l * 0.6);
  c = mix(c, uTint.rgb, g); al = mix(al, 1.0, g);
  gl_FragColor = vec4(c, al);
}`,
})

/** A box with rounded corners in plan and a rounded bevel on its arrises. No bottom face (the camera never sees it). */
export function slabGeometry(THREE, [bx, by, bz], corner = 0.12, bevel = 0.034, nc = 7, nb = 5) {
  const pos = [], nor = [], idx = [], ring = []
  for (let q = 0; q < 4; q += 1) {
    const sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1
    for (let i = 0; i <= nc; i += 1) { const a = (q + i / nc) * Math.PI / 2; ring.push([sx * (bx - corner), sz * (bz - corner), Math.cos(a), Math.sin(a)]) }
  }
  const n = ring.length, rows = []
  for (let s = 0; s < 2; s += 1) for (let j = 0; j <= nb; j += 1) { const f = ((s === 0 ? 1 - j / nb : -j / nb) * Math.PI) / 2; rows.push([(s === 0 ? 1 : -1) * (by - bevel) + bevel * Math.sin(f), f]) }
  for (const [y, f] of rows) for (const [cx, cz, dx, dz] of ring) { const r = corner - bevel + bevel * Math.cos(f); pos.push(cx + dx * r, y, cz + dz * r); nor.push(dx * Math.cos(f), Math.sin(f), dz * Math.cos(f)) }
  for (let r = 0; r < rows.length - 1; r += 1) for (let i = 0; i < n; i += 1) { const a = r * n + i, b = r * n + ((i + 1) % n), c = a + n, d = b + n; idx.push(a, b, c, b, d, c) }
  const top = pos.length / 3
  pos.push(0, by, 0); nor.push(0, 1, 0)
  for (const [cx, cz, dx, dz] of ring) { pos.push(cx + dx * (corner - bevel), by, cz + dz * (corner - bevel)); nor.push(0, 1, 0) }
  for (let i = 0; i < n; i += 1) idx.push(top, top + 1 + ((i + 1) % n), top + 1 + i)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}
