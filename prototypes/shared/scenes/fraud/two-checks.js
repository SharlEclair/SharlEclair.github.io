/**
 * ?fraud=two-checks (the default): the river of ?fraud=current, with the project's two stages made plain.
 * It shares that scene's river, cards and output stage.
 * 1. The big ring is stage 1. Fraud flows in red among the rest; a line of light sweeps the ring, and the reds are thrown out as they reach it.
 * 2. The few it is unsure about turn amber and queue at a second, small ring, stage 2. There a blade of light reads one card at a time:
 *    cleared cards turn silver and rejoin the river, the last of the fraud turns red and is thrown out the same way as before.
 */
import { createRiver, streamPoint, pause, PATH, ZA, ROW_LEN, HALF } from './current-river.js'
import { createCards, bakeRelief } from './current-cards.js'
import { createPost } from './current-post.js'

const RAD = Math.PI / 180
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const seg = (p, a, b) => clamp((p - a) / (b - a))
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const smooth = (a, b, p) => { const t = seg(p, a, b); return t * t * (3 - 2 * t) }
const bump = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p))

const SPEED = 12 // how far the river moves over the whole scroll
const E = [-0.75, 0.62, 4.6] // the eddy
// Camera keys: p, target x y z, azimuth, elevation (degrees), frame height at the target, screen anchor x y, roll
const WIDE = [
  [0.0, 0.5, 0.35, -3.4, -10, 17, 7.0, 0.69, 0.5, -2],
  [0.2, 0.15, 0.35, -2.2, -14, 15, 5.8, 0.69, 0.52, -2],
  [0.38, -0.52, 0.66, 4.5, -19, 10, 2.75, 0.70, 0.5, -1],
  [0.84, -0.52, 0.64, 4.6, -15, 10, 2.65, 0.70, 0.5, -1],
  [1.0, 0.2, 0.35, 0.2, -13, 17, 6.8, 0.69, 0.55, -2],
]
const TALL = [
  [0.0, 0.4, 0.3, -3.4, -8, 20, 12, 0.5, 0.3, -2],
  [0.2, 0.2, 0.3, -2.0, -11, 18, 11.5, 0.5, 0.3, -2],
  [0.38, -0.66, 0.62, 4.5, -15, 11, 3.6, 0.5, 0.31, -1],
  [0.84, -0.66, 0.62, 4.6, -13, 11, 3.5, 0.5, 0.31, -1],
  [1.0, 0.3, 0.2, 0.2, -10, 21, 12, 0.59, 0.3, -2],
]
/** Cubic Hermite through the keys, so the camera never stops at one. Tangents are flat at both ends. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h)
  const slope = (k, c) => (k === 0 || k === keys.length - 1 ? 0 : (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0]))
  const t2 = t * t, t3 = t2 * t
  for (let c = 1; c < a.length; c += 1) out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1, c)
  return out
}

// The unsure ones: where each meets the big ring, and the verdict of the second check (0 cleared, 1 fraud).
const AMBER = [
  { cross: 0.07, u: -1.3, v: 0.40, fate: 0 },
  { cross: 0.105, u: -0.6, v: 0.45, fate: 1 },
  { cross: 0.14, u: -1.6, v: 0.35, fate: 0 },
  { cross: 0.175, u: -0.9, v: 0.45, fate: 1 },
]
const READ = 0.37, EACH = 0.128 // the second check: when it starts, and the scroll each card gets
const VERDICT = 0.60 // the part of a card's turn at which it is decided
const RING2 = 0.50
const CLEAR = { dark: [0.90, 0.92, 0.96], light: [0.62, 0.63, 0.66] } // a cleared card: clean silver
const REDS = Array.from({ length: 13 }, (_, i) => {
  const h = (k) => { const s = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }
  return { cross: 0.03 + i * 0.068 + h(1) * 0.03, u: lerp(-2.0, 1.4, h(2)), v: lerp(-0.1, 0.45, h(3)), out: h(4), tilt: (h(5) - 0.5) * 2, h: h(6) }
})
const N = AMBER.length + REDS.length

const C = { // the reds are red all the way in; the rest are steel until stage 1 has read them
  dark: { steel: [0.72, 0.74, 0.78], amber: [0.93, 0.39, 0.065], red: [0.62, 0.030, 0.022], silver: [0.86, 0.87, 0.90] },
  light: { steel: [0.10, 0.10, 0.11], amber: [0.66, 0.30, 0.045], red: [0.52, 0.030, 0.020], silver: [0.16, 0.16, 0.17] },
}

/** The quick check, for the small flakes: a few are red from the start, and spill over the near bank at the ring. */
function spill(v) {
  const put = (a, b) => { if (v.split(a).length !== 2) throw new Error('river shader changed: ' + a); v = v.replace(a, () => b) }
  put('uniform vec2 uRes, uLeft;', 'uniform vec2 uRes, uLeft; uniform vec3 uScan;')
  put('  float l1 = 1.0 - o;', `  vec3 rr = h3(uvec3(rid, uint(ci), 41u)), rk = h3(uvec3(uint(ci), rid, 53u));
  float bad = step(rr.x, 0.009) * step(lf, 0.25), past = bad * max(z - ${ZA.toFixed(1)}, 0.0), gone = step(1e-4, past);
  o *= 1.0 - bad;
  float l1 = 1.0 - o;`)
  put('  vec3 C, T, B, N; pathFrame(z, C, T, B, N);', `  float away = 1.0 - exp(-past * 1.1);
  z = mix(z, ${ZA.toFixed(1)} + 0.9 * away + past * 0.16, gone);
  v += bad * (0.14 + 0.55 * sin(min(past * 0.9, 3.14159)) * gone); // a hop, then over the side
  vec3 C, T, B, N; pathFrame(z, C, T, B, N);`)
  put('  vec3 b = cross(n, t);', `  vec3 b = cross(n, t);
  if (gone > 0.5) {
    c -= B * away * (u + 2.35 + 0.75 * rk.y);
    c.y -= 0.15 * past * past * (0.8 + 0.4 * rk.z);
    float an = past * (0.8 + 1.2 * rr.z), cs = cos(an), sn = sin(an);
    vec3 ax = normalize(T * 0.9 + B * (rk.x - 0.5) + N * (rk.y - 0.5));
    n = n * cs + cross(ax, n) * sn + ax * dot(ax, n) * (1.0 - cs); t = t * cs + cross(ax, t) * sn + ax * dot(ax, t) * (1.0 - cs); b = cross(n, t);
  }`)
  put('* size_near * uSize;', '* size_near * uSize * (1.0 + 0.5 * bad);')
  put('  float vis = step(rb.x * 0.999, keep);', '  if (gone > 0.5) keep = uKeep;\n  float vis = max(step(rb.x * 0.999, keep), gone * step(0.9, uKeep));')
  put('  float fog = exp(', `  float behind = (uScan.x - u) * sign(uScan.y), near = exp(-pow((z - ${ZA.toFixed(1)}) / 0.34, 2.0));
  float scan = near * abs(uScan.z) * (exp(-pow(behind / 0.13, 2.0)) + 0.30 * abs(uScan.y) * smoothstep(0.0, 0.1, behind) * exp(-max(behind, 0.0) * 0.9));
  col += vec3(1.0, 0.92, 0.80) * scan * (0.9 + 0.8 * ra.z);
  if (bad > 0.5) col = vec3(0.95, 0.035, 0.022) * (mix(0.75, 0.30, gone) + 1.2 * dot(studio(R, 0.2), vec3(0.33)) + 1.4 * exp(-past * 1.4) * gone + 1.2 * scan);
  float fog = exp(`)
  put('    a *= fog;\n', '    col = mix(col, vec3(0.70, 0.36, 0.08), min(scan, 0.85));\n    if (bad > 0.5) col = vec3(0.60, 0.028, 0.020) * (0.8 + 0.4 * ra.z);\n    a *= fog;\n')
  put('  float left = smoothstep(uLeft.x, uLeft.y, s0.x);', '  a *= 1.0 - smoothstep(3.0, 4.6, past);\n  float left = smoothstep(uLeft.x + 0.10 * gone, mix(uLeft.y, uLeft.x + 0.28, gone), s0.x);')
  return v
}

/** `onLabel(i, x, y, show)` is called every frame with where the name of stage i belongs: CSS pixels on the stage, show 0 to 1. */
export async function createScene({ THREE, renderer, size, theme, onLabel = null }) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1, 0.2, 90)
  const own = []
  const keep = (x) => { own.push(x); return x }

  const river = keep(createRiver(THREE))
  const uScan = { value: new THREE.Vector3() } // the sweep of stage 1: where across the river, direction and speed (-1 to 1), strength
  for (const m of [river.mesh.material, river.shadow.material]) { m.vertexShader = spill(m.vertexShader); m.uniforms.uScan = uScan }
  const cards = keep(createCards(THREE, await bakeRelief(THREE), N, river.u.uLeft))
  scene.add(river.shadow, river.mesh, cards.shadow, cards.mesh)

  // ---------------------------------------------------------------- the arc: one ribbon, a hairline in pixels with a soft skirt
  const SEG = 96, ap = [], ai = []
  for (let i = 0; i <= SEG; i += 1) { ap.push(i / SEG, -1, 0, i / SEG, 1, 0); if (i < SEG) ai.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
  const arcGeo = keep(new THREE.BufferGeometry())
  arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3))
  arcGeo.setIndex(ai)
  const arcMat = keep(new THREE.ShaderMaterial({
    uniforms: { uRes: river.u.uRes, uLeft: river.u.uLeft, uT: river.u.uT, uAmp: { value: 0 }, uBase: { value: 0.1 }, uLight: river.u.uLight, uFocus: river.u.uFocus, uAp: river.u.uAp, uCocMax: river.u.uCocMax, uHit: { value: new THREE.Vector4() }, uHitCol: { value: new THREE.Color() } },
    vertexShader: `uniform vec2 uRes; uniform float uFocus, uAp, uCocMax; uniform vec2 uLeft; varying vec2 vAt; varying float vCore, vDim;
      ${PATH}
      vec3 at(float t) { vec3 C, T, B, N; pathFrame(${ZA.toFixed(1)}, C, T, B, N); float a = (t * 1.30 - 0.15) * 3.14159265; return C + B * cos(a) * ${(HALF * 1.16).toFixed(2)} + N * (sin(a) * 1.75 - 0.05); }
      void main() {
        vec4 c0 = projectionMatrix * viewMatrix * vec4(at(position.x), 1.0), c1 = projectionMatrix * viewMatrix * vec4(at(position.x + 0.004), 1.0);
        vec2 d = normalize((c1.xy / c1.w - c0.xy / c0.w) * uRes), n = vec2(-d.y, d.x);
        float coc = min(uAp * abs(c0.w - uFocus) / (c0.w * uFocus), uCocMax);
        float w = uRes.y * 0.014 + coc * 1.5; vCore = (uRes.y * 0.00085 + coc * 0.75) / w;
        vAt = vec2(position.x, position.y);
        vDim = uRes.y * 0.0011 / (uRes.y * 0.0011 + coc * 0.75) * smoothstep(uLeft.x - 0.1, uLeft.y + 0.1, c0.x / c0.w);
        gl_Position = vec4(c0.xy + n * position.y * w * 2.0 / uRes * c0.w, c0.zw);
      }`,
    fragmentShader: `uniform float uAmp, uBase, uT, uLight; uniform vec4 uHit; uniform vec3 uHitCol; varying vec2 vAt; varying float vCore, vDim;
      void main() {
        float y = vAt.y / vCore, core = exp(-y * y), skirt = pow(max(0.0, 1.0 - abs(vAt.y)), 3.0);
        float ends = smoothstep(0.0, 0.14, vAt.x) * smoothstep(1.0, 0.86, vAt.x) * vDim;
        // light gathers low, where the river goes through, and drifts along the line
        float low = pow(abs(vAt.x - 0.5) * 2.0, 2.0);
        float run = 0.5 + 0.5 * sin(vAt.x * 9.0 - uT * 0.35) * sin(vAt.x * 4.3 + uT * 0.21 + 1.0);
        float lit = uBase + uAmp * (0.25 + 0.55 * run + 0.9 * low);
        float hit = uHit.y * exp(-pow((vAt.x - uHit.x) * 13.0, 2.0));
                vec3 col = vec3(1.0, 0.95, 0.88) * lit * (core * 1.5 + skirt * 0.07) + uHitCol * hit * (core * 1.6 + skirt * 0.25);
        if (uLight > 0.5) { float k = clamp((lit * 0.7 + hit) * core, 0.0, 0.9) * ends; gl_FragColor = vec4(mix(vec3(0.05, 0.045, 0.04), vec3(0.50, 0.22, 0.03), clamp(uAmp * run + hit, 0.0, 1.0)) * k, k); }
        else gl_FragColor = vec4(col * ends, 0.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }))
  const arc = new THREE.Mesh(arcGeo, arcMat)
  arc.frustumCulled = false; arc.renderOrder = 3
  scene.add(arc)

  // ---------------------------------------------------------------- the blade: a sheet of light seen almost edge on
  const bladeMat = keep(new THREE.ShaderMaterial({
    uniforms: { uAmp: { value: 0 }, uLight: river.u.uLight },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uAmp, uLight; // on paper the same sheet is a pale ochre wash
      void main() {
        float y = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
        float x = smoothstep(0.0, 0.30, vUv.x) * smoothstep(1.0, 0.70, vUv.x);
        float a = uAmp * y * x;
        gl_FragColor = uLight > 0.5 ? vec4(vec3(0.62, 0.33, 0.09) * a * 0.42, a * 0.42) : vec4(vec3(1.0, 0.90, 0.76) * a * 0.30, 0.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }))
  const film = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.7, 3.9)), keep(new THREE.ShaderMaterial({
    uniforms: { uScan, uLight: river.u.uLight, uLeft: river.u.uLeft },
    vertexShader: 'varying vec2 vP; varying vec4 vC; void main() { vP = position.xy; vC = gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; varying vec4 vC; uniform vec3 uScan; uniform float uLight; uniform vec2 uLeft;
      void main() {
        float in_ = length(vec2(vP.x / ${(HALF * 1.16).toFixed(2)}, (vP.y + 0.05) / 1.75));
        float mask = smoothstep(1.0, 0.93, in_) * smoothstep(-1.05, -0.25, vP.y) * smoothstep(uLeft.x - 0.1, uLeft.y + 0.1, vC.x / vC.w) * uScan.z;
        float behind = (uScan.x - vP.x) * sign(uScan.y);
        float line = 0.50 * exp(-pow(behind / 0.018, 2.0)) + 0.13 * exp(-abs(behind) / 0.09);
        float a = mask * (line + 0.075 * abs(uScan.y) * smoothstep(0.0, 0.04, behind) * exp(-max(behind, 0.0) * 0.9));
        gl_FragColor = uLight > 0.5 ? vec4(vec3(0.62, 0.33, 0.09) * a * 1.3, a * 1.3) : vec4(vec3(1.0, 0.90, 0.76) * a, 0.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })))
  {
    const o = streamPoint(ZA, 0, 0, new THREE.Vector3()), b = streamPoint(ZA, 1, 0, new THREE.Vector3()).sub(o), n = streamPoint(ZA, 0, 1, new THREE.Vector3()).sub(o)
    film.matrixAutoUpdate = false
    film.matrix.makeBasis(b, n, b.clone().cross(n)).setPosition(o)
  }
  film.frustumCulled = false; film.renderOrder = 3
  scene.add(film)
  const ringMat = keep(arcMat.clone())
  for (const n of ['uRes', 'uLeft', 'uT', 'uLight', 'uFocus', 'uAp', 'uCocMax']) ringMat.uniforms[n] = arcMat.uniforms[n]
  ringMat.uniforms.uAt = { value: new THREE.Vector3(E[0], E[1], E[2]) }
  ringMat.vertexShader = ringMat.vertexShader.replace(/vec3 at\(float t\)[^\n]*/, `uniform vec3 uAt; vec3 at(float t) { float a = t * 6.2831853; return uAt + (vec3(0.80, 0.0, 0.60) * cos(a) + vec3(0.0, 1.0, 0.0) * sin(a)) * ${RING2.toFixed(2)}; }`)
  ringMat.fragmentShader = `uniform float uAmp, uBase, uT, uLight; uniform vec4 uHit; uniform vec3 uHitCol; varying vec2 vAt; varying float vCore, vDim;
    void main() {
      float y = vAt.y / vCore, core = exp(-y * y), skirt = pow(max(0.0, 1.0 - abs(vAt.y)), 3.0);
      float run = smoothstep(-0.75, 0.9, sin((vAt.x - 0.06) * 6.2831853)) * (0.9 + 0.1 * sin(uT * 0.4)), lit = uAmp * run, hit = uHit.y * run;
      vec3 col = (vec3(1.0, 0.95, 0.88) * lit * (1.0 - 0.8 * hit) + uHitCol * hit * 0.42) * (core * 1.2 + skirt * 0.08) * uBase;
      if (uLight > 0.5) { float k = clamp((lit + hit * 0.45) * core, 0.0, 0.92) * vDim * uBase; gl_FragColor = vec4(mix(vec3(0.05, 0.045, 0.04), uHitCol * 0.7, hit) * k, k); }
      else gl_FragColor = vec4(col * vDim, 0.0);
    }`
  const ring = new THREE.Mesh(arcGeo, ringMat)
  ring.frustumCulled = false; ring.renderOrder = 5
  scene.add(ring)
  const blade = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.62, RING2 * 1.9)), bladeMat)
  blade.frustumCulled = false; blade.renderOrder = 5
  scene.add(blade)

  const post = keep(createPost(THREE))

  // ---------------------------------------------------------------- theme
  const back = new THREE.Color()
  let name = 'dark'
  function setTheme(next) {
    name = next === 'light' ? 'light' : 'dark'
    const dark = name === 'dark'
    back.set(dark ? '#08080a' : '#e8e6db')
    river.u.uLight.value = cards.u.uLight.value = dark ? 0 : 1
    river.shadow.visible = cards.shadow.visible = !dark
  }

  // ---------------------------------------------------------------- camera
  let aspect = 1, pxH = 900, cssW = 1, cssH = 1
  function resize(w, h, dpr = 1) {
    aspect = w / h
    cssW = w; cssH = h
    pxH = h * dpr
    river.u.uRes.value.set(w * dpr, h * dpr)
    if (aspect > 1.3) river.u.uLeft.value.set(-0.30, 0.16)
    else river.u.uLeft.value.set(-3, -2.9)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
  const wide = [], tall = [], cam = []
  const T = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  const TAN = Math.tan(13 * RAD)
  function aim(p, sx, sy) {
    track(WIDE, p, wide)
    track(TALL, p, tall)
    const k = smooth(0.75, 1.45, aspect)
    for (let c = 1; c < wide.length; c += 1) cam[c] = lerp(tall[c], wide[c], k)
    const [, tx, ty, tz, az, el, H, ax, ay, roll] = cam
    const a = (az + sx * 1.4) * RAD, e = (el - sy * 1.0) * RAD, dist = H / (2 * TAN)
    dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    T.set(tx, ty, tz)
    camera.position.copy(T).addScaledVector(dir, dist)
    camera.up.set(0, 1, 0)
    camera.lookAt(T)
    camera.rotateZ(roll * RAD)
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    camera.position.addScaledVector(right, -(ax - 0.5) * H * aspect).addScaledVector(up, (ay - 0.5) * H)
    camera.updateMatrixWorld()
    // focus rides with the cards while they matter, and with the river before and after
    tmp.set(E[0], E[1], E[2]).sub(camera.position)
    const focus = lerp(dist, -tmp.dot(dir), bump(p, 0.24, 0.38, 0.86, 0.98))
    const s = pxH / 900
    for (const u of [river.u, cards.u]) { u.uFocus.value = focus; u.uAp.value = lerp(70, 210, smooth(5, 2.2, H)) * s; u.uCocMax.value = 26 * s }
    river.u.uFar.value = Math.max(15, dist)
    river.u.uSize.value = lerp(1.3, 1, k)
    cards.u.uPxh.value = (2 * TAN) / pxH
  }

  // ---------------------------------------------------------------- the cards
  const pos = new THREE.Vector3(), eddy = new THREE.Vector3(), tmp = new THREE.Vector3(), eul = new THREE.Euler(), q = new THREE.Quaternion(), qs = new THREE.Quaternion(), q2 = new THREE.Quaternion()
  const bladeAt = new THREE.Vector3()
  const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2, 'YXZ'))
  const col = [0, 0, 0], order = Array.from({ length: N }, (_, i) => i), depth = new Float32Array(N)
  const st = Array.from({ length: N }, () => new Float32Array(16))
  const mix3 = (a, b, t) => { for (let i = 0; i < 3; i += 1) col[i] = lerp(a[i], b[i], t) }
  function put(i, scale, alpha, wear, touch, light) {
    const s = st[i]
    s[0] = pos.x; s[1] = pos.y; s[2] = pos.z; s[3] = scale
    s[4] = q.x; s[5] = q.y; s[6] = q.z; s[7] = q.w
    s[8] = col[0]; s[9] = col[1]; s[10] = col[2]; s[11] = alpha
    s[12] = wear; s[13] = scale; s[14] = touch; s[15] = light
    depth[i] = dir.dot(pos)
  }
  const nearer = (a, b) => depth[a] - depth[b]

  /** Whose turn it is at the second check (g moves on in steps), and how far the blade is through that card. */
  function turnAt(p) {
    const x = clamp((p - READ) / EACH, 0, AMBER.length), k = Math.min(AMBER.length - 1, Math.floor(x)), f = x - k
    return { g: k + ease(clamp((f - 0.78) / 0.22)), sweep: clamp((f - 0.10) / 0.46), on: p < READ ? 0 : bump(f, 0.04, 0.12, 0.54, 0.66) }
  }
  function cast(p, time) {
    const pal = C[name]
    let hx = 0, hy = 0, hr = 0, vy = 0, vr = 0
    const turn = turnAt(p)
    for (let i = 0; i < AMBER.length; i += 1) {
      const m = AMBER[i], z = ZA + (p - m.cross) * SPEED, say = READ + EACH * (i + VERDICT)
      const w = ease(seg(p, m.cross + 0.01, m.cross + 0.27)), read = smooth(m.cross - 0.004, m.cross + 0.02, p)
      streamPoint(Math.min(z, ZA + 4), m.u, m.v, pos)
      // the queue: a line that leads to the middle of the small ring and moves up one place at a time
      const s = Math.max(0, i - turn.g), near = smooth(1, 0, s)
      eddy.set(E[0] + s * 0.56, E[1] + s * 0.03 + Math.sin(time * 0.5 + i * 2) * 0.012, E[2] - s * 0.40)
      pos.lerp(eddy, w)
      pos.y += Math.sin(w * Math.PI) * 0.45
      eul.set(lerp(-0.34, -0.14, near) + 0.04 * Math.sin(time * 0.37 + i) + (1 - w) * 1.1, lerp(0.50, -0.20, near) + 0.05 * Math.sin(time * 0.29 + i * 2.1), lerp(0.16, 0.05, near), 'YXZ')
      q.setFromEuler(eul)
      qs.copy(FLAT).slerp(q, smooth(0, 0.8, w))
      q.copy(qs)
      let scale = lerp(0.10, lerp(0.25, 0.38, near), ease(w)), alpha = smooth(m.cross - 0.05, m.cross - 0.02, p), light = 1, wear = smooth(0.2, 0.7, w)
      const touch = bump(p, m.cross - 0.012, m.cross, m.cross + 0.005, m.cross + 0.05), known = smooth(say - 0.02, say + 0.012, p)
      if (known > 0) mix3(pal.amber, m.fate ? pal.red : CLEAR[name], known)
      else mix3(pal.steel, pal.amber, read)
      if (m.fate === 0) {
        // cleared: back over the river and into it
        const b = ease(seg(p, say + 0.012, say + 0.20))
        streamPoint(E[2] - 1.0 + (p - say) * SPEED * 0.9, 0.55 + i * 0.2, 0.08, tmp)
        pos.lerp(tmp, b)
        pos.y += Math.sin(b * Math.PI) * 0.22
        q.slerp(FLAT, ease(seg(p, say + 0.02, say + 0.18)))
        scale = lerp(scale, 0.085, b)
        alpha = 1 - smooth(say + 0.17, say + 0.21, p)
      } else {
        // fraud: thrown out over the near side, like the ones at the big ring
        const b = seg(p, say + 0.012, say + 0.19)
        pos.y += Math.sin(Math.min(1, b * 2.2) * Math.PI) * 0.16 - 2.5 * b * b; pos.x -= 1.0 * b; pos.z += 0.5 * b
        q2.setFromEuler(eul.set(-1.5 * b, 0.9 * b, 1.1 * b, 'YXZ'))
        q.multiply(q2)
        alpha *= 1 - smooth(0.75, 1, b); wear *= 1 - known
      }
      if (touch > hy) { hy = touch; hx = m.u; hr = 0 }
      const flare = (m.fate ? 0.14 : name === 'dark' ? 0.20 : 0.42) * known * (m.fate ? 1 : 1 - smooth(say + 0.08, say + 0.18, p))
      put(i, scale, alpha, wear, touch * 1.1 + flare, light)
      const v = bump(p, say - 0.02, say + 0.004, say + 0.03, say + 0.075)
      if (v > vy) { vy = v; vr = m.fate }
    }
    ringMat.uniforms.uHit.value.set(0, vy, 0, 0)
    ringMat.uniforms.uHitCol.value.setRGB(...(vr ? [1.0, 0.05, 0.03] : name === 'dark' ? [1.9, 1.85, 1.7] : [0.1, 0.1, 0.1]))
    for (let i = 0; i < REDS.length; i += 1) {
      const m = REDS[i], z = ZA + (p - m.cross) * SPEED, b = seg(p, m.cross, m.cross + 0.26), e = b * b * (1.6 - 0.6 * b)
      streamPoint(Math.min(z, ZA) + (z > ZA ? (z - ZA) * 0.45 : 0), m.u, m.v, pos)
      pos.x -= e * lerp(0.7, 1.7, m.out); pos.y += Math.sin(Math.min(1, b * 2.2) * Math.PI) * 0.16 - e * 2.3
      q.copy(FLAT)
      q2.setFromEuler(eul.set(b * (1.4 + m.tilt), b * 1.2 * m.tilt, b * 0.9, 'YXZ'))
      q.multiply(q2)
      const touch = bump(p, m.cross - 0.012, m.cross, m.cross + 0.005, m.cross + 0.05)
      mix3(pal.red, pal.red, 1)
      put(AMBER.length + i, lerp(0.09, 0.16, smooth(0, 0.4, b)), (1 - smooth(0.72, 1, b)) * smooth(m.cross - 0.5, m.cross - 0.38, p), 0.3, 0.22 + touch * 0.9, 1)
      if (touch > hy) { hy = touch; hx = m.u; hr = 1 }
    }
    order.sort(nearer)
    const { pos: aP, quat: aQ, col: aC, mix: aM } = cards.attrs
    for (let k = 0; k < N; k += 1) {
      const s = st[order[k]], o = k * 4
      for (let j = 0; j < 4; j += 1) { aP.array[o + j] = s[j]; aQ.array[o + j] = s[4 + j]; aC.array[o + j] = s[8 + j]; aM.array[o + j] = s[12 + j] }
    }
    aP.needsUpdate = aQ.needsUpdate = aC.needsUpdate = aM.needsUpdate = true
    // a red or amber touch runs up the nearer leg of the arc (B points right, so u < 0 is the left leg, t near 1)
    const h = arcMat.uniforms
    h.uHit.value.set(hx < 0 ? 0.90 : 0.10, hy, 0, 0)
    const c = hr ? C.dark.red : C.dark.amber
    h.uHitCol.value.setRGB(c[0], c[1], c[2])
  }

  // ---------------------------------------------------------------- frame
  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 9 : ctx.time, dark = name === 'dark'
    aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
    const u = river.u
    u.uFlow.value = (p * SPEED + time * 0.16) / ROW_LEN
    u.uT.value = time + 1.6 + p * 4.5
    u.uFront.value = lerp(ZA - 0.5, 15, ease(seg(p, 0.02, 0.62)))
    u.uCalm.value = lerp(0.86, 0.55, smooth(0.4, 1, p))
    const touched = smooth(0.0, 0.2, p) * (1 - 0.45 * smooth(0.75, 1, p))
    u.uTouch.value = (0.05 + 0.75 * touched) * (dark ? 1 : 0)
    arcMat.uniforms.uBase.value = dark ? 0.06 : 0.38
    arcMat.uniforms.uAmp.value = touched * 0.62
    const swing = time * 0.55 + p * 6, wideShot = 1 - bump(p, 0.24, 0.34, 0.9, 0.98)
    uScan.value.set(-Math.cos(swing) * 2.8, Math.sin(swing) || 1e-3, wideShot)
    cast(p, time)
    const turn = turnAt(p), sweep = lerp(-0.33, 0.33, turn.sweep), on = turn.on
    ringMat.uniforms.uAmp.value = dark ? 0.24 : 0.62
    ringMat.uniforms.uBase.value = smooth(0.12, 0.30, p)
    // the sheet stands a few degrees off the line of sight, so it reads as a thin shaft and as one line across the cards
    const base = Math.atan2(dir.x, dir.z)
    bladeAt.set(E[0] + Math.cos(base) * sweep, E[1], E[2] - Math.sin(base) * sweep)
    const yaw = Math.atan2(camera.position.x - bladeAt.x, camera.position.z - bladeAt.z) + 0.018, nx = Math.cos(yaw), nz = -Math.sin(yaw)
    blade.position.copy(bladeAt)
    blade.rotation.set(0, yaw + Math.PI / 2, 0)
    bladeMat.uniforms.uAmp.value = on
    cards.u.uBlade.value.set(nx, nz, on * (dark ? 1 : 0.8), bladeAt.x * nx + bladeAt.z * nz)
    cards.u.uKey.value = lerp(1, 0.55, on)
    if (onLabel) { // each name sits on top of its ring
      const name = (i, show) => { tmp.project(camera); onLabel(i, (tmp.x / 2 + 0.5) * cssW, (0.5 - tmp.y / 2) * cssH, show) }
      streamPoint(ZA, 0, 0, tmp); tmp.y += 1.72
      name(0, 1 - smooth(0.22, 0.32, p) + smooth(0.92, 0.98, p))
      tmp.set(E[0], E[1] + RING2, E[2])
      name(1, bump(p, 0.30, 0.38, 0.86, 0.93))
    }
  }

  function render(rend, ctx, target) {
    const time = ctx.reduced ? 0 : ctx.time, dark = name === 'dark'
    post.render(rend, scene, camera, target ?? null, { time, back, paper: !dark, exposure: dark ? (aspect < 0.8 ? 1.5 : 1.12) : 0.9, bloom: 0.35, grain: dark ? 0.07 : 0.03 })
  }

  setTheme(theme)
  resize(size.w, size.h, size.dpr)
  update({ p: 0.5, time: 0, pointer: { sx: 0, sy: 0 } })
  await post.warm(renderer, scene, camera)
  await pause()
  // first use uploads buffers and the relief: one object per task, then one whole frame of the output passes
  renderer.initTexture(cards.u.tRelief.value)
  const parts = [river.mesh, river.shadow, cards.mesh, cards.shadow, arc, film, ring, blade], shown = parts.map((o) => o.visible)
  for (const o of parts) o.visible = false
  for (const o of parts) {
    await pause()
    o.visible = true
    renderer.setRenderTarget(post.hdr)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    o.visible = false
  }
  parts.forEach((o, i) => { o.visible = shown[i] })
  await pause()

  return {
    scene, camera, animated: true, update, resize, render, setTheme,
    warm: (rend) => post.warm(rend, scene, camera),
    dispose() { for (const o of own) o.dispose() },
  }
}
