/**
 * ?sql=loop-glass  "The Loop" in smoked optical glass: four thick slabs (ASK, SAFETY CHECK, RUN, ANSWER) floating in black.
 * A small ingot of light sinks through them and shows the engraving it passes. RUN answers with an ember hairline fracture; the light
 * leaves by a glass fibre beside the stack, through two small nodes (diagnose, fix), comes back in at SAFETY CHECK, closes the
 * fracture on its second pass and dissolves into ANSWER, which lights up whole.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time and the pointer.
 * Glass shaders and geometry: loop-glass-glsl.js. Baked line work: loop-glass-tex.js. Output: loop-glass-post.js.
 */
import * as G from './loop-glass-glsl.js'
import { makeEngraving, makeFracture, makeNames } from './loop-glass-tex.js'
import { createPost } from './loop-glass-post.js'

const RAD = Math.PI / 180
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, p) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t) }
const bump = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p))
const pause = () => new Promise((r) => setTimeout(r))
/** Cubic Hermite through [p, value, slope] keys. */
function curve(k, p) {
  if (p <= k[0][0]) return k[0][1]
  for (let i = 1; i < k.length; i += 1) {
    if (p > k[i][0]) continue
    const a = k[i - 1], b = k[i], h = b[0] - a[0], t = (p - a[0]) / h, t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * h * a[2] + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * h * b[2]
  }
  return k[k.length - 1][1]
}

const NAMES = ['ASK', 'SAFETY CHECK', 'RUN', 'ANSWER']
const B = [1.6, 0.18, 1.15], PITCH = 1.08
const Y = [1.5, 0.5, -0.5, -1.5].map((k) => k * PITCH)
const HUB = [0, 0.34] // where the light passes, x and z
const TOUCH = Y[2] + B[1] + 0.03 // the ingot resting on RUN

// ---- timing of the ingot
const FALL = [[0, Y[0] + 0.56, 0], [0.05, Y[0] + 0.52, -3.5], [0.12, Y[0], -9], [0.205, Y[1], -9.5], [0.3, TOUCH, -9], [0.316, TOUCH + 0.045, 0], [0.338, TOUCH, 0], [0.352, TOUCH, 0], [0.392, Y[2], 0]]
const LAND = [[0.618, Y[1], 0], [0.672, Y[2], -15], [0.8, Y[3], 0]]

// camera: p, target x, y, azimuth, elevation (degrees), frame height in units, target's place in the frame (x, y from the top)
const WIDE = [
  [0, 0.05, 1.36, 17, 23, 4.5, 0.69, 0.47],
  [0.3, 0.32, 0.06, 21, 21, 5.75, 0.665, 0.5],
  [0.5, 0.35, 0, 24, 20, 6.1, 0.675, 0.5],
  [0.72, 0.35, -0.12, 27, 19.5, 6.35, 0.675, 0.5],
  [1, 0.32, -0.05, 30, 19, 6.55, 0.675, 0.5],
]
const TALL = [
  [0, 0.42, 0.1, 17, 23, 11, 0.5, 0.32],
  [0.3, 0.4, 0.05, 21, 21, 11.2, 0.5, 0.315],
  [0.5, 0.35, 0, 24, 20, 11.6, 0.5, 0.315],
  [0.72, 0.35, -0.05, 27, 19.5, 11.9, 0.5, 0.315],
  [1, 0.32, 0, 30, 19, 12, 0.5, 0.315],
]
function track(keys, p, out) { // as in tumbler3d: Hermite, flat at both ends, never stopping at a key
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h), t2 = t * t, t3 = t2 * t
  const slope = (k, c) => (k === 0 || k === keys.length - 1 ? 0 : (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0]))
  for (let c = 1; c < a.length; c += 1) out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1, c)
}

// ---- light colours, linear
const WARM = [1, 0.8, 0.56], EMBER = [1, 0.13, 0.035], AMBER = [1, 0.46, 0.11], CLEAR = [0.72, 1, 0.82]
const hues = (w, e, a, c) => [[0, w], [0.3, w], [0.312, e], [0.43, e], [0.47, a], [0.525, a], [0.565, c], [0.7, c], [0.77, w], [1, w]]
const DARK = { warm: WARM, amber: AMBER, clear: CLEAR, keys: hues(WARM, EMBER, AMBER, CLEAR) }
const DAY = { warm: [1, 0.5, 0.12], amber: [1, 0.3, 0.03], clear: [0.1, 0.62, 0.32] } // pale light would not read on paper
DAY.keys = hues(DAY.warm, [0.85, 0.05, 0.015], DAY.amber, DAY.clear)
DAY.whole = DAY.keys[9][1] = [1, 0.74, 0.36]
DARK.whole = WARM
function hue(HUES, p, out) {
  let i = 0
  while (i < HUES.length - 2 && p > HUES[i + 1][0]) i += 1
  const [a, A] = HUES[i], [b, C] = HUES[i + 1], t = smooth(a, b, p)
  for (let c = 0; c < 3; c += 1) out[c] = lerp(A[c], C[c], t)
}

const THEMES = {
  dark: {
    hue: DARK,
    skyT: [0.022, 0.025, 0.03], skyB: [0.0035, 0.0038, 0.0045],
    box: [[8.5, 8.8, 9.2], [8.5, 7.2, 5.6], [0.6, 0.62, 0.63], [1.5, 1.45, 1.35]],
    sig: [[1.5, 1.36, 1.24], [1.9, 1.7, 1.5], [2.3, 2.15, 1.95], [1.2, 1.2, 1.2]], clear: [0.95, 0.55, 0.75],
    body: [0.011, 0.0118, 0.0128], rim: [0.2, 0.22, 0.24], good: [0.07, 0.3, 0.17], eng: 0.32, name: [0.5, 0.51, 0.5],
    ember: [1.5, 0.1, 0.022], heal: [0.5, 1.0, 0.72], line: [0.035, 0.04, 0.046], light: 1, face: 1.75, lit: 1.25,
  },
  light: {
    hue: DAY,
    skyT: [0.78, 0.83, 0.8], skyB: [0.3, 0.36, 0.32],
    box: [[2.2, 2.2, 2.15], [2.2, 2.15, 2.05], [3.2, 3.2, 3.1], [0.9, 0.9, 0.88]],
    sig: [[0.7, 0.48, 0.58], [0.92, 0.64, 0.77], [1.12, 0.8, 0.95], [0.58, 0.4, 0.48]], clear: [1.1, 0.3, 0.66],
    body: [0.145, 0.195, 0.17], rim: [0.05, 0.085, 0.068], good: [0.01, 0.17, 0.08], eng: 0.85, name: [0.03, 0.042, 0.036],
    ember: [0.75, 0.028, 0.01], heal: [0.1, 0.5, 0.28], line: [0.2, 0.25, 0.22], light: 0.8, face: 1.0, lit: 0.8,
  },
}

export async function createScene({ THREE, renderer, size, theme }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 1, 90)
  const own = [], keep = (x) => { own.push(x); return x }
  const v3 = (a) => new THREE.Vector3(...a), u = (value) => ({ value })
  const mesh = (g, m, order) => { const o = new THREE.Mesh(g, keep(m)); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o }

  // ---------------------------------------------------------------- bakes
  const names = keep(await makeNames(THREE, NAMES))
  const engraving = []
  for (let i = 0; i < 4; i += 1) { engraving.push(keep(makeEngraving(THREE, i, B, HUB))); await pause() }
  const fracture = keep(makeFracture(THREE, B, HUB))
  await pause()

  // ---------------------------------------------------------------- shared uniforms: studio, ingot, light
  // four softboxes, each hung where one kind of surface mirrors it: front bevels, right bevels, top faces, upright corners
  const FACE = [[0, 0.78, 0.63], [0.63, 0.78, 0], [0, 1, 0], [0.7, 0, 0.7]].map((a) => v3(a).normalize()), HANG = [[0, 0.4, -0.9], [0, 1, 0], [0, 1, 0], [0, 1, 0]].map(v3)
  const boxC = FACE.map((a) => a.clone()), boxU = FACE.map((a) => a.clone()), boxX = FACE.map((a) => a.clone())
  const S = {
    uBoxC: u(boxC), uBoxU: u(boxU), uBoxX: u(boxX), uBoxS: u([[0.2, 0.14, 0.32, 0.08], [0.16, 0.16, 0.2, 0.1], [0.1, 0.06, 0.3, 0.13], [0.12, 0.5, 0.1, 0.3]].map((a) => new THREE.Vector4(...a))),
    uBoxK: u([0, 1, 2, 3].map(() => new THREE.Vector3())), uSkyT: u(new THREE.Vector3()), uSkyB: u(new THREE.Vector3()),
    uL: u(new THREE.Vector3()), uQ: u(new THREE.Matrix3()), uS: u(new THREE.Vector3()), uPc: u(new THREE.Vector3()), uLc: u(new THREE.Vector3()), uPon: u(1), uPx: u(0.007), uPaper: u(0),
    uEmber: u(new THREE.Vector3()), uHeal: u(new THREE.Vector3()), uName: u(new THREE.Vector3()), tCrk: u(fracture), tName: u(names),
  }
  const glass = (at, b, gap, eng, row, hub = HUB) => ({
    uHub: u(new THREE.Vector2(...hub)),
    uC: u(v3(at)), uB: u(v3(b)), uGap: u(new THREE.Vector2(...gap)), uSig: u(new THREE.Vector3()), uBody: u(new THREE.Vector3()), uRim: u(new THREE.Vector3()), uEng: u(0),
    uLit: u(new THREE.Vector3()), uSpread: u(9), uCrk: u(new THREE.Vector4()), uRow: u(row), tEng: u(eng),
  })

  // ---------------------------------------------------------------- slabs, bottom one first
  const slabGeo = keep(G.slabGeometry(THREE, B)), gap = PITCH - 2 * B[1]
  const slabs = Y.map((y, i) => {
    const uni = glass([0, y, 0], B, [i ? gap : 0, i < 3 ? gap : 0], engraving[i], i)
    mesh(slabGeo, G.glassMaterial(THREE, S, uni), 10 - i).position.y = y
    return uni
  })

  // ---------------------------------------------------------------- the fibre and its two nodes
  const X = B[0], mid = (Y[1] + Y[2]) / 2, NB = [0.1, 0.13, 0.1]
  const bend = new THREE.CatmullRomCurve3([
    [X, Y[2], HUB[1]], [X + 0.42, Y[2] - 0.03, HUB[1] + 0.02], [X + 0.88, Y[2] + 0.02, HUB[1] + 0.1], [X + 1.16, mid - 0.26, HUB[1] + 0.16],
    [X + 1.16, mid + 0.26, HUB[1] + 0.16], [X + 0.88, Y[1] - 0.02, HUB[1] + 0.1], [X + 0.42, Y[1] + 0.03, HUB[1] + 0.02], [X, Y[1], HUB[1]],
  ].map(v3), false, 'centripetal')
  const fibreUni = { uU: u(-1), uOn: u(0), uKeep: u(0), uWake: u(new THREE.Vector3()), uLine: u(new THREE.Vector3()) }
  mesh(keep(new THREE.TubeGeometry(bend, 150, 0.0135, 10)), G.fibreMaterial(THREE, S, fibreUni), 11)
  await pause()
  const LUT = 200, LEN = bend.getLength(), pts = [], tans = []
  for (let i = 0; i <= LUT; i += 1) { pts.push(bend.getPointAt(i / LUT)); tans.push(bend.getTangentAt(i / LUT)) }
  const nodeAt = [0, 1].map((k) => { const y = mid + (k ? 0.26 : -0.26); let best = 0; pts.forEach((q, i) => { if (Math.abs(q.y - y) + Math.max(0, X + 1 - q.x) * 9 < Math.abs(pts[best].y - y) + Math.max(0, X + 1 - pts[best].x) * 9) best = i }); return best / LUT })
  const nodeGeo = keep(G.slabGeometry(THREE, NB, 0.055, 0.03, 5, 4))
  const nodes = nodeAt.map((t, i) => {
    const at = pts[Math.round(t * LUT)], uni = glass(at.toArray(), NB, [0, 0], engraving[3], -1, [0, 0])
    mesh(nodeGeo, G.glassMaterial(THREE, S, uni), 13 - i).position.copy(at)
    return uni
  })
  // distance along: inside RUN, the fibre, inside SAFETY CHECK
  const D1 = X - HUB[0], D2 = D1 + LEN, D3 = D2 + X - HUB[0]
  const DETOUR = [[0.35, 0, 0], [0.45, D1 + nodeAt[0] * LEN, 14], [0.55, D1 + nodeAt[1] * LEN, 14], [0.622, D3, 0]]

  const ingot = mesh(keep(new THREE.BoxGeometry(2, 2, 2)), G.ingotMaterial(THREE, S), 20)

  // ---------------------------------------------------------------- behind (dark) and below (light)
  const ink = new THREE.Color().setRGB(0.0092, 0.0092, 0.0104, THREE.LinearSRGBColorSpace), paper = new THREE.Color('#e8e6db')
  const back = mesh(keep(new THREE.PlaneGeometry(40, 30)), G.backdropMaterial(THREE, { uInk: u(new THREE.Vector3(ink.r, ink.g, ink.b)), uHaze: u(new THREE.Vector3(0.0105, 0.0125, 0.0155)) }), -10)
  const tableUni = { uSize: u(v3(B)), uTint: u(new THREE.Vector4(1, 0.72, 0.36, 0)) }
  const table = mesh(keep(new THREE.PlaneGeometry(14, 12)), G.tableMaterial(THREE, tableUni), -9)
  table.rotation.x = -Math.PI / 2
  table.position.set(0, Y[3] - B[1] - 0.42, 0)

  // ---------------------------------------------------------------- theme
  const post = keep(createPost(THREE))
  let T = THEMES.dark
  function setTheme(next) {
    const light = next === 'light'
    T = THEMES[light ? 'light' : 'dark']
    S.uSkyT.value.set(...T.skyT); S.uSkyB.value.set(...T.skyB); S.uPaper.value = light ? 1 : 0
    T.box.forEach((k, i) => S.uBoxK.value[i].set(...k))
    S.uEmber.value.set(...T.ember); S.uHeal.value.set(...T.heal); S.uName.value.set(...T.name)
    fibreUni.uLine.value.set(...T.line)
    slabs.forEach((s, i) => { s.uSig.value.set(...T.sig[i]); s.uBody.value.set(...T.body); s.uRim.value.set(...T.rim); s.uEng.value = T.eng })
    nodes.forEach((s) => { s.uSig.value.set(...T.sig[0]); s.uBody.value.set(...T.body); s.uRim.value.set(...T.rim).multiplyScalar(1.6); s.uEng.value = 0; s.uSpread.value = 0.13 })
    back.visible = !light; table.visible = light
  }

  // ---------------------------------------------------------------- frame
  let aspect = 1, rows = 900, region = [0, 0, 1, 1]
  function resize(w, h, dpr = 1) {
    aspect = w / h; rows = h * dpr
    region = aspect > 1.3 ? [0.35, 0, 1, 1] : [0, 0, 1, aspect < 0.8 ? 0.7 : 1]
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
  const wide = [], tall = [], cam = []
  const aimAt = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  function aim(p, sx, sy) {
    track(WIDE, p, wide); track(TALL, p, tall)
    const k = smooth(0.75, 1.45, aspect)
    for (let c = 1; c < wide.length; c += 1) cam[c] = lerp(tall[c], wide[c], k)
    const [, tx, ty, az, el, H, ax, ay] = cam, a = (az + sx * 1.8) * RAD, e = (el - sy * 1.2) * RAD
    dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    aimAt.set(tx, ty, 0)
    camera.position.copy(aimAt).addScaledVector(dir, H / (2 * Math.tan((camera.fov * RAD) / 2)))
    camera.lookAt(aimAt)
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1)
    camera.position.addScaledVector(right, -(ax - 0.5) * H * aspect).addScaledVector(up, (ay - 0.5) * H)
    S.uPx.value = H / rows
    back.position.set(0.2, 0, 0).addScaledVector(dir, -9)
    back.quaternion.copy(camera.quaternion)
  }

  const at = new THREE.Vector3(), tx = new THREE.Vector3(), ty = new THREE.Vector3(), tz = new THREE.Vector3(), basis = new THREE.Matrix4(), col = [0, 0, 0]
  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 0 : ctx.time
    const idle = Math.sin(time * 1.1)

    // ---- where the ingot is
    const s = curve(DETOUR, p), thin = p > 0.34 && p < 0.63 ? smooth(D1 - 0.35, D1 + 0.05, s) * (1 - smooth(D2 - 0.05, D2 + 0.35, s)) : 0
    tx.set(1, 0, 0)
    if (p < 0.35) at.set(HUB[0], curve(FALL, p) + idle * 0.012 * (1 - smooth(0, 0.08, p)), HUB[1])
    else if (p >= 0.622) at.set(HUB[0], curve(LAND, p), HUB[1])
    else if (s < D1) at.set(HUB[0] + s, curve(FALL, p), HUB[1])
    else if (s < D2) {
      const f = ((s - D1) / LEN) * LUT, i = Math.min(LUT - 1, Math.floor(f))
      at.lerpVectors(pts[i], pts[i + 1], f - i); tx.lerpVectors(tans[i], tans[i + 1], f - i).normalize()
    } else at.set(X - (s - D2), Y[1], HUB[1])
    const yaw = 0.5 * (1 - smooth(0.02, 0.3, p))
    if (yaw > 0) tx.set(Math.cos(yaw), 0, Math.sin(yaw))
    ty.set(0, 0, 1).addScaledVector(tx, -tx.z).normalize(); tz.copy(ty); ty.crossVectors(tz, tx)
    basis.makeBasis(tx, ty, tz)
    ingot.quaternion.setFromRotationMatrix(basis)
    S.uQ.value.setFromMatrix4(basis).transpose()
    ingot.position.copy(at)
    S.uL.value.copy(at)

    // ---- how it shines
    const melt = smooth(0.775, 0.88, p), hit = bump(p, 0.297, 0.304, 0.306, 0.36), sick = bump(p, 0.31, 0.36, 0.43, 0.47)
    S.uS.value.set(lerp(lerp(0.17, 0.15, thin) , 0.62, melt), lerp(lerp(0.042, 0.011, thin), 0.004, melt), lerp(lerp(0.066, 0.011, thin), 0.3, melt))
    S.uPon.value = 1 - smooth(0.0, 0.75, melt)
    ingot.visible = S.uPon.value > 0.001
    hue(T.hue.keys, p, col)
    const power = (1 + hit * 0.9 - sick * 0.35 - thin * 0.35) * (1 + 0.025 * idle) * (1 - melt * 0.4) * T.light
    S.uLc.value.set(...col).multiplyScalar(power)
    S.uPc.value.set(...col).addScalar(0.12).multiplyScalar(T.face * (1 + hit * 0.8 - sick * 0.45))

    // ---- RUN: the fracture, and how it closes
    const run = slabs[2], front = smooth(0.3, 0.315, p) * 0.16 + smooth(0.306, 0.41, p) * 0.94, close = smooth(0.645, 0.725, p), well = smooth(0.655, 0.75, p)
    run.uCrk.value.set(front * (1 - close) > 0.002 ? front * (1 - close) : 0, (0.62 + hit * 0.9) * (1 - smooth(0.64, 0.69, p)) , smooth(0.63, 0.66, p), smooth(0.63, 0.67, p) * 0.5)
    for (let c = 0; c < 3; c += 1) {
      run.uSig.value.setComponent(c, lerp(T.sig[2][c], T.clear[c], well))
      run.uRim.value.setComponent(c, lerp(T.rim[c], T.good[c], well))
      run.uLit.value.setComponent(c, T.good[c] * well * 0.5)
    }
    // ---- ANSWER
    const whole = smooth(0.77, 0.9, p), ans = slabs[3]
    ans.uLit.value.set(...T.hue.whole).multiplyScalar(T.lit * whole * (1 + 0.015 * idle))
    ans.uSpread.value = 0.05 + 4.2 * smooth(0.77, 0.9, p)
    // ---- fibre and nodes keep a trace of what went through them
    const seen = smooth(0.4, 0.62, p), rest = 1 - 0.8 * smooth(0.62, 0.84, p)
    fibreUni.uU.value = (s - D1) / LEN
    fibreUni.uOn.value = thin
    fibreUni.uKeep.value = seen > 0 ? 0.07 * rest * T.light : 0
    fibreUni.uWake.value.set(...T.hue.clear).lerp(tx.set(...T.hue.amber), 1 - smooth(0.5, 0.6, p))
    nodes[0].uLit.value.set(...T.hue.amber).multiplyScalar(smooth(0.43, 0.46, p) * (0.5 + 1.1 * bump(p, 0.43, 0.455, 0.47, 0.53)) * rest * T.lit * 1.6)
    nodes[1].uLit.value.set(...T.hue.clear).multiplyScalar(smooth(0.53, 0.56, p) * (0.4 + 0.9 * bump(p, 0.53, 0.555, 0.57, 0.62)) * rest * T.lit * 1.6)
    tableUni.uTint.value.w = whole

    aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
    // the softboxes follow the camera but lag behind it, so highlights travel along the bevels as it drifts
    for (let i = 0; i < 4; i += 1) {
      boxC[i].copy(FACE[i]).multiplyScalar(2 * FACE[i].dot(dir)).sub(dir).applyAxisAngle(up.set(0, 1, 0), lerp(i === 2 ? 14 : 8, i === 2 ? -4 : -5, p) * RAD)
      if (i === 2) boxC[i].y += 0.07
      boxC[i].normalize()
      boxU[i].copy(HANG[i]).addScaledVector(boxC[i], -HANG[i].dot(boxC[i])).normalize()
      boxX[i].crossVectors(boxU[i], boxC[i])
    }
  }

  function render(rend, ctx, target) {
    const time = ctx.reduced ? 0 : ctx.time
    post.render(rend, scene, camera, target ?? null, T === THEMES.dark
      ? { time, region, back: ink, bloom: aspect < 0.8 ? 0.4 : 0.55, grain: 0.03, exposure: 1.1 }
      : { time, region, back: ink, paper, grain: 0.012, exposure: 0.95 })
  }

  setTheme(theme)
  resize(size.w, size.h, size.dpr)

  /** Compile for the targets really used, then draw each piece once (first use uploads its buffers and textures), one per task. */
  let warmed = null
  const warm = (rend = renderer) => (warmed ??= (async () => {
    update({ p: 0.36, time: 0, pointer: { sx: 0, sy: 0 } })
    await post.compile(rend, scene, camera)
    const probe = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), all = [...scene.children], shown = all.map((o) => o.visible)
    for (const t of [names, fracture, ...engraving]) { rend.initTexture(t); await pause() }
    for (const o of all) {
      all.forEach((q) => { q.visible = q === o })
      const before = rend.getRenderTarget()
      rend.setRenderTarget(probe); rend.render(scene, camera); rend.setRenderTarget(before)
      await pause()
    }
    all.forEach((o, i) => { o.visible = shown[i] })
    probe.dispose()
  })())
  await warm(renderer)

  return { scene, camera, animated: true, update, resize, render, setTheme, warm, dispose() { for (const o of own) o.dispose() } }
}
