/**
 * The river of ?fraud=current: about 48,000 card-shaped flakes in one instanced draw with no per-instance data.
 * A flake is (row, column): the row slides along the path with `uFlow`, the column fixes its sheet and lane, a hash of both gives
 * the rest. Rows are drawn far to near, so plain "over" blending is always in order and no depth buffer or MSAA is needed.
 * Each quad is widened by its circle of confusion and thinned by the same area, which gives depth of field and stable distant flakes.
 */
/** A new task: lets the page draw between heavy steps, and unlike a timer it is not slowed down in a hidden tab. */
export const pause = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r() }; c.port2.postMessage(0) })

export const ZA = -3 // where the arc of light stands
export const Z0 = -27, Z1 = 11
export const HALF = 2.35 // half width of the settled river

// ---- the path, once in GLSL and once in JS
export const PATH = /* glsl */ `
vec2 pathXY(float z) { float n = max(z - 1.0, 0.0); return vec2(1.35 * sin(0.21 * z + 0.9) + 0.035 * n * n, 0.32 * sin(0.17 * z + 2.2)); }
void pathFrame(float z, out vec3 C, out vec3 T, out vec3 B, out vec3 N) {
  C = vec3(pathXY(z), z);
  T = normalize(vec3(pathXY(z + 0.1) - pathXY(z - 0.1), 0.2));
  B = normalize(vec3(T.z, -0.10 * sin(0.21 * z + 0.4), -T.x));
  N = normalize(cross(T, B));
}`
const px = (z) => { const n = Math.max(z - 1, 0); return 1.35 * Math.sin(0.21 * z + 0.9) + 0.035 * n * n }
const py = (z) => 0.32 * Math.sin(0.17 * z + 2.2)
/** World point at (along z, across u, up v). `out` is a Vector3. */
export function streamPoint(z, u, v, out) {
  let tx = px(z + 0.1) - px(z - 0.1), ty = py(z + 0.1) - py(z - 0.1), tz = 0.2, l = 1 / Math.hypot(tx, ty, tz)
  tx *= l; ty *= l; tz *= l
  let bx = tz, by = -0.10 * Math.sin(0.21 * z + 0.4), bz = -tx
  l = 1 / Math.hypot(bx, by, bz); bx *= l; by *= l; bz *= l
  let nx = ty * bz - tz * by, ny = tz * bx - tx * bz, nz = tx * by - ty * bx
  l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l
  return out.set(px(z) + bx * u + nx * v, py(z) + by * u + ny * v, z + bz * u + nz * v)
}

// ---- the studio both the flakes and the cards reflect: one warm key from behind right, a cool strip, a dim front card
export const STUDIO = /* glsl */ `
float softbox(vec3 r, vec3 c, vec2 hs, float s) {
  vec3 x = normalize(vec3(c.z, 0.0, -c.x)), y = cross(c, x);
  float k = dot(r, c);
  vec2 q = abs(vec2(dot(r, x), dot(r, y))) / max(k, 0.05);
  return k > 0.0 ? smoothstep(hs.x + s, hs.x - s, q.x) * smoothstep(hs.y + s, hs.y - s, q.y) : 0.0;
}
vec3 studio(vec3 r, float rough) {
  vec3 c = mix(vec3(0.010, 0.011, 0.014), vec3(0.030, 0.032, 0.038), smoothstep(-0.4, 0.9, r.y));
  c += vec3(3.6, 3.3, 2.95) * softbox(r, normalize(vec3(0.62, 0.50, -0.60)), vec2(0.42, 0.10), 0.08 + rough);
  c += vec3(0.30, 0.33, 0.38) * softbox(r, normalize(vec3(-0.35, 0.92, 0.18)), vec2(0.60, 0.10), 0.10 + rough);
  c += vec3(0.80, 0.76, 0.70) * softbox(r, normalize(vec3(0.72, 0.28, 0.63)), vec2(0.10, 0.60), 0.08 + rough);
  return c;
}`

export const ROWS = 232, COLS = 207, SHEETS = 3 // 48,024
export const ROW_LEN = (Z1 - Z0) / ROWS

const VERT = /* glsl */ `
precision highp float; precision highp int;
uniform float uFlow, uT, uFront, uCalm, uFocus, uAp, uCocMax, uShadow, uLight, uTouch, uKeep, uFar, uSize;
uniform vec2 uRes, uLeft;
varying vec2 vUv; varying vec3 vCol; varying float vA; varying vec4 vS;
${PATH}
${STUDIO}
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 h3(uvec3 v) { return vec3(pcg(v) >> 8u) / 16777215.0; }
// height of a sheet above the path: loose folds upstream, a long slow swell once settled
float fold(float u, float z, float k, float o) {
  float loose = 0.50 * sin(0.50 * z + 0.70 * u + k * 0.55 + uT * 0.16) + 0.24 * sin(0.92 * z - 1.15 * u - k * 0.8 - uT * 0.13 + 1.3) + 0.07 * sin(1.9 * z + 1.7 * u + k * 1.6 + uT * 0.21);
  float still = 0.12 * sin(0.55 * z + 0.55 * u + uT * 0.12) + 0.045 * sin(1.25 * z - 1.1 * u + k * 0.5 - uT * 0.15) - 0.028 * u * u;
  return mix(loose * uCalm, still, o);
}
void main() {
  float size_near;
  int row = gl_InstanceID / ${COLS}, ci = gl_InstanceID - row * ${COLS};
  float shift = floor(uFlow);
  uint rid = uint(row - int(shift) + 100000);
  vec3 ra = h3(uvec3(rid, uint(ci), 7u)), rb = h3(uvec3(uint(ci), rid, 19u));
  int sheet = ci / ${COLS / SHEETS}, lane = ci - sheet * ${COLS / SHEETS};
  float k = float(sheet) - 1.0, lf = (float(lane) + 0.5) / ${(COLS / SHEETS).toFixed(1)} * 2.0 - 1.0;
  float z = ${Z0.toFixed(1)} + (float(row) + fract(uFlow) + 0.5 * float(lane & 1) + 0.33 * k) * ${ROW_LEN.toFixed(5)};
  // order: spreads downstream from the arc
  float o = smoothstep(${(ZA - 0.2).toFixed(2)}, ${(ZA + 3.4).toFixed(2)}, z + 0.5 * sin(lf * 4.0)) * (1.0 - smoothstep(uFront - 3.0, uFront, z));
  float l1 = 1.0 - o;
  z += l1 * (ra.x - 0.5) * 0.26;
  float across = mix(lf + (ra.y - 0.5) * 0.05, lf, o);
  across += l1 * 0.060 * sin(across * 6.0 + 0.8 * z + k * 1.9 + uT * 0.12); // the school gathers into streams
  float u = across * ${HALF.toFixed(2)} * mix(1.0 + 0.16 * sin(0.7 * z + uT * 0.1) + 0.06 * sin(2.1 * z + k), 1.0, o);
  float j = (ra.z - 0.5); j = j * abs(j) * 4.0;
  float gap = mix(0.26, 0.17, o);
  float v = fold(u, z, k, o) + k * gap + l1 * j * 0.40;
  float e = 0.12;
  float du = (fold(u + e, z, k, o) - v + k * gap + l1 * j * 0.40) / e, dz = (fold(u, z + e, k, o) - v + k * gap + l1 * j * 0.40) / e;
  vec3 C, T, B, N; pathFrame(z, C, T, B, N);
  vec3 c = C + B * u + N * v;
  float jt = mix(0.13, 0.05, o);
  float lit = mix(1.0, 1.25, o); // slopes are read a little steeper than they are
  vec3 n = normalize(N - B * (du * lit + (rb.x - 0.5) * jt) - T * (dz * lit + (rb.y - 0.5) * jt));
  size_near = 1.0 - 0.36 * l1 * smoothstep(-5.0, 6.0, z);
  float yaw = (rb.z - 0.5) * mix(0.36, 0.03, o);
  vec3 t = normalize(T + B * yaw); t = normalize(t - n * dot(t, n));
  vec3 b = cross(n, t);
  if (uShadow > 0.5) c += vec3(-0.34, -0.72, 0.20);

  vec4 cv = viewMatrix * vec4(c, 1.0);
  float d = -cv.z;
  vec4 cc = projectionMatrix * cv;
  vec2 s0 = cc.xy / cc.w;
  // half axes in pixels
  float size = mix(0.85 + 0.45 * ra.x, 1.0, o) * size_near * uSize;
  vec3 ha = t * 0.056 * size, hb = b * 0.0245 * size;
  vec4 pa = projectionMatrix * viewMatrix * vec4(c + ha, 1.0), pb = projectionMatrix * viewMatrix * vec4(c + hb, 1.0);
  vec2 A = (pa.xy / pa.w - s0) * uRes * 0.5, Bp = (pb.xy / pb.w - s0) * uRes * 0.5;
  float la = length(A), lb = length(Bp);
  vec2 n1 = la > lb ? A / max(la, 1e-4) : Bp / max(lb, 1e-4), n2 = vec2(-n1.y, n1.x);
  float coc = min(uAp * abs(d - uFocus) / (d * uFocus), uCocMax);
  if (uShadow > 0.5) coc = max(coc, 0.075 / d * uRes.y);
  float g = 0.6 + coc;
  // widen along the longer axis and across it; the area lost to blur comes off the opacity
  vec2 P = position.xy;
  vec2 off = P.x * A + P.y * Bp;
  if (la > lb) off += P.x * n1 * g + P.y * n2 * g * (dot(Bp, n2) < 0.0 ? -1.0 : 1.0);
  else off += P.y * n1 * g + P.x * n2 * g * (dot(A, n2) < 0.0 ? -1.0 : 1.0);
  float thin = abs(A.x * Bp.y - A.y * Bp.x) / max(max(la, lb), 1e-3), lon = max(la, lb);
  float gain = (thin + 0.25) * lon / ((thin + g) * (lon + g)) * 1.25;
  // wide discs are thinned out: fewer, a little stronger
  float keep = clamp(55.0 / (coc * coc + 1.0), 0.06, 1.0) * uKeep;
  float vis = step(rb.x * 0.999, keep);
  float a = min(gain / max(keep, 0.06) * uKeep * mix(1.0, 0.75, smoothstep(6.0, 20.0, coc)), 1.0);
  float ax = la > lb ? la : thin, by = la > lb ? thin : lb;
  vS = vec4(g / (ax + g), g / (by + g), coc / (coc + 2.5), min(ax, by));

  // light
  vec3 V = normalize(cameraPosition - c);
  if (dot(n, V) < 0.0) n = -n;
  vec3 nn = normalize(n + (t * P.x + b * P.y) * 0.10);
  vec3 R = reflect(-V, nn);
  float side = 0.22 + 0.78 * smoothstep(-1.1, 0.8, u / ${HALF.toFixed(2)}) ; // the river shades itself away from the key
  side *= mix(0.45, 1.0, smoothstep(-1.4, 0.8, k + v));
  side *= 1.0 - mix(0.60 * smoothstep(-4.0, 6.0, z), 0.30 * smoothstep(2.0, 9.5, z), o); // and falls away from it towards the lens
  vec3 tone = mix(vec3(0.80, 0.82, 0.86), vec3(0.95, 0.90, 0.84), step(0.62, ra.x)); // steel, pearl
  tone = mix(tone, vec3(0.80, 0.60, 0.40), step(0.78, rb.y) * (0.25 + 0.75 * l1)); // brass, mostly before the arc
  vec3 col = tone * studio(R, 0.06 + 0.17 * l1) * side;
  col += tone * (0.012 + 0.030 * l1 * smoothstep(-0.2, 0.9, dot(n, normalize(vec3(0.3, 0.5, 0.8))))) * side;
  float sheetOfLight = exp(-pow((z - ${ZA.toFixed(1)}) / 0.10, 2.0)) + 0.16 * exp(-abs(z - ${ZA.toFixed(1)}) / 0.5);
  col += vec3(1.0, 0.93, 0.84) * sheetOfLight * uTouch * (0.35 + 0.65 * abs(dot(n, T)) + 0.4 * ra.z);
  float fog = exp(-max(d - uFar, 0.0) * 0.075) * smoothstep(${Z0.toFixed(1)}, ${(Z0 + 7).toFixed(1)}, z) * (1.0 - smoothstep(${(Z1 - 2).toFixed(1)}, ${(Z1 - 0.2).toFixed(1)}, z));
  float left = smoothstep(uLeft.x, uLeft.y, s0.x);
  if (uLight > 0.5) {
    // ink on paper: the same reflections, read as graphite sheen on dark flakes
    float lum = dot(col, vec3(0.3, 0.6, 0.1));
    vec3 ink = mix(vec3(0.018, 0.019, 0.022), vec3(0.060, 0.056, 0.050), ra.z);
    col = ink + vec3(0.62, 0.60, 0.56) * smoothstep(0.05, 1.5, lum) * 0.8;
    col = mix(col, vec3(0.36, 0.17, 0.035), step(0.955, rb.y) * l1 * 0.8);
    a *= fog;
  } else { col *= fog; a *= mix(1.0, 0.0, 1.0 - fog) ; }
  if (uShadow > 0.5) { col = vec3(0.10, 0.075, 0.045); a *= 0.30; }
  vA = a * left;
  vCol = col;
  vUv = P;
  gl_Position = vec4(cc.xy + off / uRes * 2.0 * cc.w, cc.z, cc.w);
  if (rb.z < l1 * smoothstep(0.55, 1.05, abs(lf)) * 0.85) vis = 0.0; // the loose river has no straight bank
  if (vis < 0.5 || vA < 0.004 || d < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vCol; varying float vA; varying vec4 vS;
void main() {
  // a rounded rectangle whose corner radius is the blur: a card in focus, a disc far out of it
  vec2 q = max(abs(vUv) - (1.0 - vS.xy), 0.0) / vS.xy;
  float r = length(q);
  float a = 1.0 - smoothstep(mix(0.0, 0.72, vS.z), 1.0, r);
  float big = smoothstep(5.0, 14.0, vS.w) * (1.0 - vS.z);
  float lip = smoothstep(0.55, 0.0, r) * smoothstep(0.80, 0.94, max(abs(vUv.x), abs(vUv.y)));
  vec3 c = vCol * (1.0 + big * lip * 0.9);
  a *= vA;
  gl_FragColor = vec4(c * a, a);
}`

export function createRiver(THREE) {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  geo.instanceCount = ROWS * COLS
  const u = {
    uFlow: { value: 0 }, uT: { value: 0 }, uFront: { value: Z0 }, uCalm: { value: 1 }, uFocus: { value: 15 }, uAp: { value: 60 }, uCocMax: { value: 26 },
    uFar: { value: 15 }, uSize: { value: 1 }, uLight: { value: 0 }, uTouch: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uLeft: { value: new THREE.Vector2(-2, -1.9) },
  }
  const make = (shadow) => new THREE.ShaderMaterial({
    uniforms: { ...u, uShadow: { value: shadow ? 1 : 0 }, uKeep: { value: shadow ? 0.45 : 1 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  const mesh = new THREE.Mesh(geo, make(false)), shadow = new THREE.Mesh(geo, make(true))
  mesh.frustumCulled = shadow.frustumCulled = false
  shadow.renderOrder = 0; mesh.renderOrder = 2
  return { mesh, shadow, u, dispose() { geo.dispose(); mesh.material.dispose(); shadow.material.dispose() } }
}
