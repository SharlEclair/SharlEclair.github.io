/**
 * ?sql=archive (default)  The Archive. Thousands of dark glass panes stand in rows: the records of a database. A question comes in as a ribbon of light and
 * wakes the panes that match. Partway through it snaps, and its ends glow red. Close up, the ends are drawn together and fuse in warm
 * light. The mended ribbon runs through to the end, and the matching panes rise and settle into one clean block: the answer.
 */
import { createPost } from '../fraud/current-post.js'
import { clamp, lerp, seg, ease, smooth, bump, createRig, COMMON, LINE, stripGeo, over } from './archive-rig.js'

const X = (z) => 1.5 * Math.sin(0.46 * z + 0.75) + 0.35 - 0.36 * (z - 0.4), DX = (z) => 0.69 * Math.cos(0.46 * z + 0.75) - 0.36
const ZB = 0.4, YR = 1.02 // where the ribbon snaps, and how high it flies
const B = [X(ZB), YR, ZB]
const KEYS = [
  [0.0, 0.5, 0.6, -3.4, -26, 23, 6.6, 0.68, 0.5, 0],
  [0.24, 0.9, 0.8, -1.2, -23, 22, 5.2, 0.68, 0.5, 0],
  [0.42, B[0], B[1], B[2], -34, 15, 2.1, 0.69, 0.47, 0],
  [0.64, B[0], B[1], B[2], -24, 13, 1.8, 0.69, 0.47, 0],
  [1.0, 0.6, 1.92, -1.6, -17, 15, 6.2, 0.69, 0.50, 0],
]
const SX = 0.46, SZ = 0.40, COLS = 46, ROWS = 62, HW = 0.185, HH = 0.31
const AC = 8, AR = 4, AT = [0.75, 2.62, -1.4], AYAW = -17 * Math.PI / 180 // the answer block

const PATH = /* glsl */ `
uniform float uHead, uGap, uWave, uRed, uDown;
const float ZB = ${ZB.toFixed(2)};
float X(float z) { return 1.5 * sin(0.46 * z + 0.75) + 0.35 - 0.36 * (z - 0.4); }
float dX(float z) { return 0.69 * cos(0.46 * z + 0.75) - 0.36; }
vec3 path(float z) { return vec3(X(z), ${YR.toFixed(2)} + 0.09 * sin(0.9 * (z - ZB) + uT * 0.25), z); }
const vec3 COOL_D = vec3(0.74, 0.88, 1.0), GOLD_D = vec3(1.0, 0.50, 0.135), RED_D = vec3(1.0, 0.045, 0.025);
const vec3 COOL_L = vec3(0.035, 0.05, 0.075), GOLD_L = vec3(0.56, 0.29, 0.045), RED_L = vec3(0.60, 0.03, 0.02);
vec3 cool() { return uLight > 0.5 ? COOL_L : COOL_D; } vec3 gold() { return uLight > 0.5 ? GOLD_L : GOLD_D; } vec3 red() { return uLight > 0.5 ? RED_L : RED_D; }
float healed(float z) { return smoothstep(0.0, 1.4, uWave - abs(z - ZB)); } // warm light spreading both ways from the mend`

const PANE_V = /* glsl */ `
${COMMON}
${PATH}
attribute vec4 iCell; // x, z, two hashes
attribute vec4 iTo; // answer place x y z, delay
uniform float uRise;
varying vec2 vQ; varying vec4 vGeo, vLit; varying vec3 vRef; varying float vA, vR, vUp, vWy;
void main() {
  float z = iCell.y, r = iCell.z, m = iCell.w;
  vec3 h = h3(r * 91.0 + m * 37.0);
  float dist = (iCell.x - X(z)) / sqrt(1.0 + dX(z) * dX(z));
  float near = exp(-dist * dist / 0.62), wide = exp(-dist * dist / 3.2);
  float match = step(0.62, m), g = healed(z);
  float passed = smoothstep(0.0, 1.1, uHead - z);
  float lit = passed * near * (0.06 + 0.94 * match) + 0.05 * wide * passed;
  lit += exp(-pow((z - uHead) / 0.55, 2.0)) * near * 0.6;
  lit *= 1.0 - uDown * mix(0.72, 1.0, smoothstep(ZB - 1.0, ZB + 0.3, z)) * (1.0 - g);
  float rb = length(vec2(iCell.x - X(ZB), z - ZB)), hurt = uRed * exp(-rb * rb / 1.5) * (0.18 + 0.50 * match);
  vec3 tint = mix(cool(), gold(), g * 0.85);
  vec3 c = vec3(iCell.x, ${HH.toFixed(2)} * (0.86 + 0.28 * h.x), z);
  float yaw = (h.y - 0.5) * 0.16, up = 0.0; vec2 hw = vec2(${HW.toFixed(3)}, ${HH.toFixed(2)} * (0.86 + 0.28 * h.x));
#ifdef HERO
  float k = clamp((uRise - iTo.w * 0.45) / 0.55, 0.0, 1.0); up = k;
  float lift = smoothstep(0.0, 0.45, k), go = smoothstep(0.22, 1.0, k); go = go * go * (3.0 - 2.0 * go);
  vec3 from = c + vec3(0.0, lift * 1.1, 0.0);
  c = mix(from, iTo.xyz, go); c.y += 0.25 * sin(go * 3.14159) ;
  yaw = mix(yaw, ${AYAW.toFixed(4)}, go); hw = mix(hw, vec2(${HW.toFixed(3)}, ${HH.toFixed(2)}), go);
  tint = mix(tint, mix(gold(), cool(), 0.12), go); lit = mix(lit, 0.50 + 0.22 * h.z, smoothstep(0.0, 0.5, k)); hurt = 0.0;
#else
  lit *= 1.0 - max(iTo.w, 0.6) * smoothstep(0.0, 0.5, uRise);
#endif
  vec3 ax = vec3(cos(yaw), 0.0, -sin(yaw)), ay = vec3(0.0, 1.0, 0.0), n = cross(ax, ay);
  vec4 cc = projectionMatrix * viewMatrix * vec4(c, 1.0);
  float d = max(cc.w, 0.05), px = d / (uRes.y * 0.5 * projectionMatrix[1][1]), soft = (0.7 + cocAt(d)) * px; // world size of a pixel
  vec2 e = position.xy * (hw + soft * 1.05);
  vec3 P = c + ax * e.x + ay * e.y;
  vQ = e; vGeo = vec4(hw, soft, px); vR = r; vUp = up; vWy = P.y;
  vLit = vec4(mix(tint, red(), clamp(hurt * 1.6, 0.0, 1.0)), max(lit, hurt * 0.8));
  vRef = reflect(normalize(P - cameraPosition), n);
  vec4 pc = projectionMatrix * viewMatrix * vec4(P, 1.0);
  float fog = exp(-max(d - uFocus - 2.0, 0.0) * 0.10) * smoothstep(-18.0, -11.0, z);
  vA = fog * leftFade(cc) * smoothstep(0.5, 1.6, d);
  gl_Position = pc;
#ifdef HERO
  if (uRise < 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
  if (vA < 0.004 || cc.w < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const PANE_F = /* glsl */ `
precision highp float;
uniform float uLight;
varying vec2 vQ; varying vec4 vGeo, vLit; varying vec3 vRef; varying float vA, vR, vUp, vWy;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  float d = box(vQ, vGeo.xy, 0.020), a = smoothstep(vGeo.z, -vGeo.z, d);
  if (a < 0.003) discard;
  float y = vQ.y / vGeo.y * 0.5 + 0.5, x = vQ.x / vGeo.x * 0.5 + 0.5;
  float ew = max(0.0065, vGeo.z * 1.3), edge = exp(-pow(max(-d, 0.0) / ew, 1.4)) * (0.12 + 0.88 * 0.0065 / ew), top = edge * smoothstep(0.6, 1.0, y);
  // a record: short engraved lines
  float id = floor(y * 9.0), ln = y * 9.0 - id, len = 0.30 + 0.58 * fract(sin(id * 12.9898 + vR * 517.0) * 43758.5453);
  float rec = smoothstep(0.30, 0.42, ln) * smoothstep(0.70, 0.58, ln) * smoothstep(0.12, 0.14, x) * smoothstep(len + 0.02, len, x) * step(0.5, id) * step(id, 7.5) * smoothstep(0.028, 0.010, vGeo.z);
  vec3 R = normalize(vRef); float L = vLit.a;
  float sheen = pow(max(dot(R, normalize(vec3(0.55, 0.34, -0.76))), 0.0), 26.0) + 0.35 * smoothstep(0.02, 0.0, abs(x - 0.35 - 0.4 * y + R.x * 0.7) - 0.05) * 0.2;
  float low = mix(smoothstep(-0.05, 0.75, y), 1.0, vUp); // the floor is dark
  vec3 col; float al = a * vA;
#ifdef HERO
  al *= mix(smoothstep(0.50, 0.62, vWy), 1.0, smoothstep(0.35, 0.6, vUp)); // it comes up from between its neighbours
#endif
  if (uLight > 0.5) {
    col = mix(vec3(0.20, 0.20, 0.185), vec3(0.60, 0.59, 0.55), smoothstep(-0.1, 1.0, y)) + 0.25 * sheen;
#ifdef HERO
    L = min(L * mix(1.0, 1.75, vUp), 1.0);
#endif
    col = mix(col, vec3(0.10, 0.10, 0.11), clamp(edge * 1.1 + top * 0.3 + rec * 0.34, 0.0, 0.92));
    col = mix(col, vLit.rgb, clamp(L * (0.55 + 0.35 * y + edge * 0.4), 0.0, 0.96));
    col = mix(col, vec3(0.86, 0.84, 0.78), rec * L * 0.75);
    al *= mix(0.80, 0.97, max(L, vUp));
  } else {
    col = vec3(0.0085, 0.0105, 0.0145) * (0.5 + y) + vec3(0.60, 0.68, 0.80) * (sheen * 0.10 + top * 0.20 + edge * 0.035 + rec * 0.010);
    col += vLit.rgb * L * (0.05 + 0.20 * y * y + edge * 0.95 + top * 0.9 + rec * 0.65);
    col *= low; al *= 0.93;
  }
  gl_FragColor = vec4(col * al, al);
}`

const STRANDS = 15
const RIB_V = /* glsl */ `
${COMMON}
${PATH}
${LINE}
attribute float iId;
varying vec4 vC; varying float vVis, vSkirt;
vec3 at(float z, float k, vec3 h, out float e) {
  vec3 c = path(z), T = normalize(vec3(dX(z), 0.0, 1.0)), Bn = vec3(T.z, 0.0, -T.x), N = vec3(0.0, 1.0, 0.0);
  float s = z - ZB, side = s < 0.0 ? -1.0 : 1.0;
  float gap = uGap * (0.16 + 0.26 * h.x); e = abs(s) - gap; // how far this strand is from its broken end
  float th = 0.75 * sin(z * 0.75 + 0.6 + uT * 0.16) , w = 0.125 * (1.0 + 0.12 * sin(z * 1.7 + uT * 0.3));
  vec3 off = (Bn * cos(th) + N * sin(th)) * k * w + (Bn * sin(z * 2.3 + h.y * 6.28 + uT * 0.4) + N * cos(z * 1.9 + h.z * 6.28 - uT * 0.33)) * 0.010;
  float fr = uGap * exp(-max(e, 0.0) / 0.22) * step(0.5, iId); // the glow strip stays straight, only strands fray
  off += (Bn * (k * 0.24 + (h.y - 0.5) * 0.16 + 0.02 * sin(uT * 1.1 + h.x * 9.0)) + N * ((h.z - 0.55) * 0.34 + 0.02 * sin(uT * 0.9 + h.y * 9.0))) * fr * fr;
  return c + off;
}
void main() {
  float glow = step(iId, 0.5), k = glow > 0.5 ? 0.0 : (iId - 1.0) / ${(STRANDS - 1).toFixed(1)} * 2.0 - 1.0, e, e2;
  vec3 h = h3(iId + 3.0);
  float z = mix(-16.0, 7.5, position.x);
  vec3 p0 = at(z, k, h, e), p1 = at(z + 0.03, k, h, e2);
  line(p0, p1, position.y, glow > 0.5 ? 0.17 : 0.0042 * (0.7 + 0.8 * h.y));
  vSkirt = glow;
  float g = healed(z), ahead = uHead - z - (glow > 0.5 ? 0.0 : h.z * 0.9);
  float end = uGap * exp(-max(e, 0.0) / 0.20), past = smoothstep(ZB - 0.02, ZB + 0.02, z);
  vec3 tint = mix(cool(), gold(), g * 0.9);
  float hurt = clamp(uDown * (1.0 - g) * (past * 0.85 + exp(-abs(z - ZB) / 0.55) * (1.0 - past)), 0.0, 1.0);
  tint = mix(tint, red(), clamp(max(hurt, end), 0.0, 1.0));
  float amp = mix(1.0, 0.36, uDown * (1.0 - g) * past) * (0.6 + 0.6 * h.x) + end * 2.2 + exp(-max(ahead, 0.0) / 0.35) * 1.3;
  float weld = exp(-pow((z - ZB) / 0.10, 2.0)) * smoothstep(0.35, 0.0, uGap) * smoothstep(0.0, 0.15, uWave); // the mend stays a little brighter
  amp += weld * (1.2 + 3.0 * exp(-uWave * 1.2));
  vC = vec4(tint, amp);
  vVis = smoothstep(0.0, 0.05, ahead) * smoothstep(0.0, mix(0.012, 0.5, glow), e + (1.0 - uGap) * mix(0.02, 0.6, glow)) * smoothstep(-16.0, -10.0, z) * smoothstep(7.5, 5.0, z);
  vec4 cc = projectionMatrix * viewMatrix * vec4(p0, 1.0);
  vVis *= leftFade(cc) * smoothstep(0.4, 1.2, cc.w) * exp(-max(cc.w - uFocus - 1.5, 0.0) * 0.16 * smoothstep(9.0, 5.0, uFocus));
  vVis *= smoothstep(0.10, 0.35, facing);
  if (glow < 0.5) vVis *= mix((vLn.y + 0.6) / (vLn.y + vLn.z), 1.0, uLight * 0.8); // the light a blurred strand spreads out
}`
const RIB_F = /* glsl */ `
precision highp float;
uniform float uLight;
varying vec4 vLn, vC; varying float vVis, vSkirt;
void main() {
  float a = vSkirt > 0.5 ? exp(-pow(vLn.x / (vLn.y + vLn.z) * 2.1, 2.0)) * 0.085 : smoothstep(vLn.y + vLn.z, vLn.y - vLn.z, abs(vLn.x)) * vLn.w;
  a *= vVis;
  if (uLight > 0.5) { float k = clamp(a * min(vC.a, 1.4) * (vSkirt > 0.5 ? 1.2 : 0.85), 0.0, 0.95); gl_FragColor = vec4(vC.rgb * k, k); }
  else gl_FragColor = vec4(vC.rgb * a * vC.a * 1.25, a * 0.15 * (1.0 - vSkirt));
}`

// the safety check: a thin sheet of light standing across the ribbon's way in
const GATE_Z = -5.6
const GATE_F = /* glsl */ `
precision highp float;
uniform float uLight, uOn, uHit; varying vec2 vP; varying float vL;
void main() {
  float e = max(abs(vP.x), abs(vP.y)), in_ = smoothstep(0.93, 0.89, abs(vP.x)) * smoothstep(1.0, 0.97, abs(vP.y));
  float r = length(vP * vec2(1.0, 0.75) - vec2(0.0, 0.22));
  float a = in_ * uOn * vL * (0.045 * (0.5 + 0.5 * vP.y) + 0.16 * (exp(-abs(abs(vP.x) - 0.90) / 0.014) + exp(-abs(abs(vP.y) - 0.955) / 0.014)) + 0.10 * uHit + 0.55 * uHit * exp(-r * r / 0.05));
  gl_FragColor = uLight > 0.5 ? vec4(vec3(0.20, 0.17, 0.12) * a, a) : vec4(vec3(0.80, 0.92, 1.0) * a, 0.0);
}`

/** `onLabel(i, x, y, show)` is called every frame with where the name of step i belongs: CSS pixels on the stage, show 0 to 1. */
export async function createScene({ THREE, renderer, size, theme, onLabel = null }) {
  const scene = new THREE.Scene(), rig = createRig(THREE, KEYS), { camera, u } = rig, own = [], keep = (x) => { own.push(x); return x }
  const mine = { uHead: { value: -16 }, uGap: { value: 0 }, uWave: { value: 0 }, uRed: { value: 0 }, uDown: { value: 0 }, uRise: { value: 0 }, uOn: { value: 1 }, uHit: { value: 0 } }
  const mat = (vertexShader, fragmentShader, defines = {}) => keep(new THREE.ShaderMaterial({ uniforms: { ...u, ...mine }, vertexShader, fragmentShader, defines, ...over(THREE) }))

  // ---- the panes, far rows first
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const cell = new Float32Array(COLS * ROWS * 4), to = new Float32Array(COLS * ROWS * 4), found = []
  for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
    const i = r * COLS + c, x = (c - 19) * SX + (r % 2) * 0.03, z = -18 + r * SZ, m = rnd()
    cell.set([x, z, rnd(), m], i * 4)
    const dist = (x - X(z)) / Math.hypot(1, DX(z))
    if (m > 0.62 && Math.abs(dist) < 0.95 && z > -6.5 && z < 3.4) found.push(i)
  }
  const n = AC * AR, picked = Array.from({ length: n }, (_, i) => found[Math.floor((i + 0.5) * found.length / n)])
  picked.sort((a, b) => cell[a * 4] - cell[b * 4])
  const hc = new Float32Array(n * 4), ht = new Float32Array(n * 4)
  for (let col = 0; col < AC; col += 1) picked.slice(col * AR, col * AR + AR).sort((a, b) => cell[b * 4 + 1] - cell[a * 4 + 1]).forEach((i, row) => {
    const k = col * AR + row, x = (col - (AC - 1) / 2) * 0.400, y = (row - (AR - 1) / 2) * 0.652
    hc.set(cell.subarray(i * 4, i * 4 + 4), k * 4)
    ht.set([AT[0] + Math.cos(AYAW) * x, AT[1] + y, AT[2] - Math.sin(AYAW) * x, clamp(0.55 * (col / (AC - 1)) + 0.35 * (1 - row / (AR - 1)) + 0.1 * rnd())], k * 4)
    to[i * 4 + 3] = 1
  })
  const panes = (cells, tos, count) => {
    const g = keep(new THREE.InstancedBufferGeometry())
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('iCell', new THREE.InstancedBufferAttribute(cells, 4))
    g.setAttribute('iTo', new THREE.InstancedBufferAttribute(tos, 4))
    g.instanceCount = count
    return g
  }
  const add = (g, m, order) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o }
  add(panes(cell, to, COLS * ROWS), mat(PANE_V, PANE_F), 1)
  const gate = add(keep(new THREE.PlaneGeometry(2, 2)), mat(`${COMMON}
    varying vec2 vP; varying float vL;
    void main() { vP = position.xy; vec4 w = projectionMatrix * viewMatrix * vec4(${X(GATE_Z).toFixed(3)} + position.x * 0.95, 0.98 + position.y * 0.66, ${GATE_Z.toFixed(1)}, 1.0); vL = leftFade(w); gl_Position = w; }`, GATE_F), 2)
  add(keep(stripGeo(THREE, 620, STRANDS + 1)), mat(RIB_V, RIB_F), 3)
  add(panes(hc, ht, n), mat(PANE_V, PANE_F, { HERO: '' }), 4)
  const post = keep(createPost(THREE)), back = new THREE.Color(), at = new THREE.Vector3(...B)

  let name = 'dark'
  function setTheme(next) { name = next === 'light' ? 'light' : 'dark'; back.set(name === 'dark' ? '#08080a' : '#e8e6db'); u.uLight.value = name === 'dark' ? 0 : 1 }
  const head = (p) => (p < 0.5 ? lerp(-11.5, ZB + 2.3, seg(p, 0, 0.35) ** 0.9) : lerp(ZB + 2.3, 8.5, ease(seg(p, 0.66, 0.86))))
  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 9 : ctx.time
    rig.aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy, at, bump(p, 0.26, 0.40, 0.68, 0.9))
    u.uT.value = time
    mine.uHead.value = head(p)
    const snap = smooth(0.345, 0.375, p), mend = ease(seg(p, 0.50, 0.60))
    mine.uGap.value = snap * (1 - mend)
    mine.uDown.value = smooth(0.35, 0.39, p)
    mine.uRed.value = snap * (1 - smooth(0.55, 0.62, p)) * (0.92 + 0.08 * Math.sin(time * 1.3))
    mine.uWave.value = 26 * seg(p, 0.578, 0.86) ** 1.9
    mine.uRise.value = seg(p, 0.70, 0.97)
    mine.uHit.value = Math.exp(-(((mine.uHead.value - GATE_Z) / 0.9) ** 2))
    mine.uOn.value = 1 - smooth(0.24, 0.34, p)
    gate.visible = mine.uOn.value > 0
    if (onLabel) labels(p)
  }
  function labels(p) {
    const z = Math.min(head(p), ZB), off = 1 - smooth(0.16, 0.25, p), name = (i, x, y, z, show) => onLabel(i, ...rig.place(x, y, z), show)
    const [x, y] = rig.place(X(z), YR + 0.45 - 0.35 * off, z), [far] = rig.place(X(z) + 1.25, YR + 0.1, z)
    onLabel(0, x + Math.max(far - x, 104) * off, y, bump(p, 0.02, 0.05, 0.27, 0.32)) // beside the ribbon's tip, then above it
    name(1, B[0], B[1] + 0.36, B[2], bump(p, 0.36, 0.40, 0.48, 0.52))
    name(2, B[0], B[1] + 0.36, B[2], bump(p, 0.53, 0.57, 0.66, 0.70))
    name(3, AT[0], AT[1] + 1.38, AT[2], smooth(0.88, 0.94, p))
  }
  function render(rend, ctx, target) { post.render(rend, scene, camera, target ?? null, { time: ctx.reduced ? 0 : ctx.time, back, paper: name === 'light', exposure: name === 'dark' ? 1.12 : 0.95, bloom: 0.55, grain: name === 'dark' ? 0.06 : 0.03 }) }
  setTheme(theme); rig.resize(size.w, size.h, size.dpr)
  update({ p: 0.5, time: 0, pointer: { sx: 0, sy: 0 } })
  await post.warm(renderer, scene, camera)
  return { scene, camera, animated: true, update, resize: rig.resize, render, setTheme, dispose() { for (const o of own) o.dispose() } }
}
