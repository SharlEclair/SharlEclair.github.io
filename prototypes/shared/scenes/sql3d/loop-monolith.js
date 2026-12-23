/**
 * ?sql=loop-monolith  "Monolith": the self-healing loop as architecture. Four immense stone platforms hang in the mist (ASK, SAFETY
 * CHECK, RUN, ANSWER), one shaft of daylight falls through their openings and a lantern sinks down it. A ring at SAFETY CHECK closes
 * around the opening and lets it by. At RUN the stone aperture is shut: ember light below, darkness under it. The lantern leaves over
 * a bridge, climbs the curved ramp past two towers (diagnose, fix), comes back in at SAFETY CHECK, the petals open, the light pours
 * all the way down and it settles over still water.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time and the pointer.
 * Geometry: loop-monolith-geo.js. Light, mist, stone, water: loop-monolith-glsl.js. Output: loop-monolith-post.js.
 */
import { makeGeo, letterTexture, coil, COIL, TOWERS, TOP, HALF, HOLE, PETALS } from './loop-monolith-geo.js'
import { COMMON, VERT, STONE, SKY, WATER, GROUND } from './loop-monolith-glsl.js'
import { createPost } from './loop-monolith-post.js'
import { bakeNoise } from './switchyard3d-tex.js'

const RAD = Math.PI / 180
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, p) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t) }
const ease = (a, b, p) => { const t = clamp((p - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10) }
const bump = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p))
const pause = () => new Promise((r) => setTimeout(r))

/** Cubic Hermite through keys [p, ...values]; flat at both ends, so nothing ever starts or stops hard. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h), t2 = t * t, t3 = t2 * t
  for (let c = 1; c < a.length; c += 1) {
    const s0 = i === 0 ? 0 : (b[c] - keys[i - 1][c]) / (b[0] - keys[i - 1][0])
    const s1 = i === keys.length - 2 ? 0 : (keys[i + 2][c] - a[c]) / (keys[i + 2][0] - a[0])
    out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * s0 + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * s1
  }
  return out
}

// Camera: p, target x y z, azimuth, elevation (degrees), frame height at the target (units), screen anchor x y
const WIDE = [
  [0.0, 0, 12.2, 0, 24, 15, 32, 0.69, 0.5],
  [0.3, 0.5, -2.6, 0, 27, 17, 34, 0.69, 0.5],
  [0.44, 5, -0.8, 0, 29.5, 16, 40, 0.7, 0.5],
  [0.66, 3.8, -2.5, 0, 33, 15, 42, 0.69, 0.5],
  [0.86, 3.6, -1.6, 0, 36, 14, 45, 0.69, 0.5],
  [1.0, 3.6, -1.2, 0, 37, 14, 47, 0.69, 0.5],
]
const TALL = [
  [0.0, 0, 8, 0, 24, 15, 74, 0.5, 0.29],
  [0.3, 0.8, -1.5, 0, 27, 17, 74, 0.5, 0.285],
  [0.44, 4.7, 0.0, 0, 29.5, 16, 80, 0.5, 0.28],
  [0.66, 4.3, -1.2, 0, 33, 15, 81, 0.5, 0.28],
  [0.86, 4.2, -0.6, 0, 36, 14, 81, 0.5, 0.28],
  [1.0, 4.2, -0.4, 0, 37, 14, 81, 0.5, 0.28],
]
const FOV = 29

// The lantern: height on the axis going in, distance along the detour, height on the axis coming back
const HOVER = 1.35
const DOWN = [[0.04, TOP[0] + 5.0], [0.12, TOP[0] + 1.5], [0.2, TOP[1] + 1.4], [0.3, TOP[2] + HOVER]]
const ROUND = [[0.355, 0], [0.45, 0.4], [0.53, 0.64], [0.625, 1]]
const BACK = [[0.615, TOP[1] + HOVER], [0.71, TOP[2] + 0.9], [0.87, TOP[3] + 0.56]]

/** The way round: RUN, bridge, one turn of the ramp, bridge, SAFETY CHECK. Sampled once by length. */
function makeRoute() {
  const pts = [], q = []
  const y = (h) => h + HOVER, x1 = COIL.x - COIL.r
  for (let i = 0; i <= 40; i += 1) { const t = i / 40; pts.push([x1 * t, y(TOP[2]), COIL.z * t * t * (3 - 2 * t)]) }
  for (let i = 1; i < 120; i += 1) { coil(i / 120, COIL.r, q); pts.push([q[0], y(q[1]), q[2]]) }
  for (let i = 0; i <= 40; i += 1) { const t = 1 - i / 40; pts.push([x1 * t, y(TOP[1]), COIL.z * t * t * (3 - 2 * t)]) }
  // round the corners off where bridge and ramp meet
  for (let k = 0; k < 14; k += 1) for (let i = 1; i < pts.length - 1; i += 1) for (let c = 0; c < 3; c += 1) pts[i][c] = (pts[i - 1][c] + 2 * pts[i][c] + pts[i + 1][c]) / 4
  const at = [0]
  for (let i = 1; i < pts.length; i += 1) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]))
  const total = at[at.length - 1]
  return (s, out) => {
    const d = clamp(s) * total
    let lo = 0, hi = at.length - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; at[m] > d ? (hi = m) : (lo = m) }
    const t = (d - at[lo]) / (at[hi] - at[lo] || 1)
    return out.set(lerp(pts[lo][0], pts[hi][0], t), lerp(pts[lo][1], pts[hi][1], t), lerp(pts[lo][2], pts[hi][2], t))
  }
}

const LOOK = {
  dark: {
    stone: [0.34, 0.335, 0.33], dark: [0.03, 0.03, 0.034], figure: [0.012, 0.012, 0.014], sky: [0.03, 0.038, 0.05], down: [0.007, 0.009, 0.012],
    sun: [0.15, 0.185, 0.235], mist: [0.7, 0.82, 1.0], beam: [0.86, 0.94, 1.0], lamp: [30, 17.4, 7.2], ember: [1.0, 0.105, 0.022], glow: 0.036, fog: [0.02, 0.002], sunDir: [-0.66, 0.5, 0.56],
  },
  light: {
    stone: [0.8, 0.74, 0.64], dark: [0.1, 0.095, 0.09], figure: [0.03, 0.03, 0.035], sky: [0.5, 0.53, 0.57], down: [0.3, 0.28, 0.25],
    sun: [2.1, 1.88, 1.5], mist: [0.5, 0.52, 0.53], beam: [2.6, 2.4, 2.0], lamp: [22, 11.5, 3.6], ember: [0.95, 0.12, 0.03], glow: 0.42, fog: [0.02, 0.001], sunDir: [-0.62, 0.72, 0.42],
  },
}

export async function createScene({ THREE, renderer, size, theme }) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FOV, 1, 20, 700)
  const own = []
  const keep = (x) => { own.push(x); return x }
  const noise = keep(await bakeNoise(THREE))
  await pause()
  const G = makeGeo(THREE)

  const U = {
    uLight: { value: 0 }, uTime: { value: 0 }, uOpen: { value: -1 }, uEmber: { value: 0 }, uGlow: { value: 0 }, uStart: { value: 80 },
    uLamp: { value: new THREE.Vector3() }, uRing: { value: new THREE.Vector3(5, 0, 0) }, uBeam: { value: new THREE.Vector4() }, uLevel: { value: new THREE.Vector4() },
    uTower: { value: new THREE.Vector2() }, uFog: { value: new THREE.Vector2() }, uRipple: { value: new THREE.Vector2() }, uSunD: { value: new THREE.Vector3(0, 1, 0) },
    uNoise: { value: noise }, uText: { value: keep(await letterTexture(THREE)) },
  }
  for (const k of ['uLampC', 'uBeamC', 'uSunC', 'uSkyC', 'uDownC', 'uMistC', 'uEmberC', 'uStone', 'uDark', 'uFigure']) U[k] = { value: new THREE.Vector3() }
  const mk = (frag, extra) => keep(new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: COMMON + frag, side: THREE.DoubleSide, ...extra }))
  const stone = mk(STONE), water = mk(WATER)
  const sky = mk(SKY, { depthWrite: false })
  const ground = mk(GROUND)

  let order = 0
  const mesh = (g, m) => { const o = new THREE.Mesh(keep(g), m); o.frustumCulled = false; o.renderOrder = order; order += 1; scene.add(o); return o }
  const lantern = mesh(G.lantern(), stone)
  mesh(G.detour(), stone)
  await pause()
  mesh(G.slab(0), stone)
  await pause()
  mesh(G.slab(1), stone)
  const ring = mesh(G.ring(), stone)
  await pause()
  const petals = keep(new THREE.InstancedMesh(keep(G.petal()), stone, PETALS))
  petals.frustumCulled = false
  petals.renderOrder = order
  order += 1
  petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(petals)
  mesh(G.slab(2), stone)
  await pause()
  mesh(G.slab(3), stone)
  const tagged = (g) => { g.setAttribute('aTag', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-1), 2)); return g }
  const pool = mesh(tagged(new THREE.CircleGeometry(HOLE[3] + 0.02, 64).rotateX(-Math.PI / 2)), water)
  pool.position.y = TOP[3] + 0.06
  mesh(tagged(new THREE.SphereGeometry(420, 16, 10)), sky)
  const floor = mesh(tagged(new THREE.PlaneGeometry(150, 150).rotateX(-Math.PI / 2)), ground)
  floor.position.set(20, TOP[3] - 5.2, 0)
  floor.renderOrder = -1 // hides the feet of the towers
  await pause()

  // ---------------------------------------------------------------- theme
  const ink = new THREE.Color('#08080a'), paper = new THREE.Color('#e8e6db')
  const post = keep(createPost(THREE))
  let name = 'dark'
  function setTheme(next) {
    name = next === 'light' ? 'light' : 'dark'
    const L = LOOK[name]
    U.uLight.value = name === 'light' ? 1 : 0
    U.uStone.value.fromArray(L.stone); U.uDark.value.fromArray(L.dark); U.uFigure.value.fromArray(L.figure)
    U.uSkyC.value.fromArray(L.sky); U.uDownC.value.fromArray(L.down); U.uSunC.value.fromArray(L.sun); U.uMistC.value.fromArray(L.mist)
    U.uBeamC.value.fromArray(L.beam); U.uEmberC.value.fromArray(L.ember); U.uFog.value.fromArray(L.fog)
    U.uSunD.value.fromArray(L.sunDir).normalize()
    U.uGlow.value = L.glow
    floor.visible = name === 'light'
  }

  // ---------------------------------------------------------------- frame
  let aspect = 1, region = [0, 0, 1, 1]
  function resize(w, h) {
    aspect = w / h
    region = aspect > 1.3 ? [0.3, 0, 1, 1] : [0, 0, 1, aspect < 0.8 ? 0.62 : 1]
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
  const wide = [], tall = [], cam = [], key = []
  const T = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  function aim(p, sx, sy) {
    track(WIDE, p, wide)
    track(TALL, p, tall)
    const k = smooth(0.75, 1.45, aspect)
    for (let c = 1; c < wide.length; c += 1) cam[c] = lerp(tall[c], wide[c], k)
    const [, tx, ty, tz, az, el, H, ax, ay] = cam
    const a = (az + sx * 1.1) * RAD, e = (el - sy * 0.8) * RAD
    dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    const dist = H / (2 * Math.tan((FOV * RAD) / 2))
    T.set(tx, ty, tz)
    camera.position.copy(T).addScaledVector(dir, dist)
    camera.lookAt(T)
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    camera.position.addScaledVector(right, -(ax - 0.5) * H * aspect).addScaledVector(up, (ay - 0.5) * H)
    U.uStart.value = Math.max(0, dist - 26)
  }

  const route = makeRoute(), at = new THREE.Vector3()
  const m4 = new THREE.Matrix4(), rot = new THREE.Matrix4(), hinge = new THREE.Matrix4()

  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 4 : ctx.time
    const L = LOOK[name], dark = name === 'dark'

    // the lantern
    if (p < 0.355) { track(DOWN, p, key); at.set(0, key[1], 0) }
    else if (p < 0.625) { track(ROUND, p, key); route(key[1], at) }
    else { track(BACK, p, key); at.set(0, key[1], 0) }
    if (p >= 0.61 && p < 0.625) at.y = lerp(at.y, track(BACK, p, key)[1], smooth(0.61, 0.625, p))
    at.y += Math.sin(time * 0.7) * 0.05 * (1 - smooth(0.78, 0.87, p)) // rests on the water at the end
    lantern.position.copy(at)
    lantern.rotation.y = 0.5 + p * 1.2
    lantern.scale.setScalar(1.25)
    U.uLamp.value.copy(at)

    // aperture: a crack of light until the lantern arrives, then shut, then open
    const shut = smooth(0.255, 0.3, p), open = ease(0.605, 0.69, p)
    const tilt = lerp(lerp(13, 0, shut), 128, open) * RAD
    U.uOpen.value = open > 0 ? lerp(-0.5, HOLE[2], smooth(0.05, 0.75, open)) : lerp(0.42, -0.6, shut)
    for (let i = 0; i < PETALS; i += 1) {
      rot.makeRotationY((i / PETALS) * Math.PI * 2 + 0.2)
      hinge.makeRotationZ(-tilt).setPosition(HOLE[2] - 0.03, TOP[2] + 0.2, 0)
      petals.setMatrixAt(i, m4.multiplyMatrices(rot, hinge))
    }
    petals.instanceMatrix.needsUpdate = true

    // light
    const breathe = 1 + 0.035 * Math.sin(time * 1.3) + 0.02 * Math.sin(time * 2.7)
    const ember = bump(p, 0.29, 0.335, 0.59, 0.655)
    const pour = smooth(0.625, 0.8, p), fail = bump(p, 0.27, 0.34, 0.6, 0.7), rest = smooth(0.8, 0.95, p)
    U.uEmber.value = ember * (1 + 0.08 * Math.sin(time * 0.9))
    const day = lerp(0.62, 1, pour) - 0.3 * fail
    U.uBeam.value.set(day, day * 0.92, day * 0.84, lerp(0.3 * (1 - shut), 0.95, pour * smooth(0.62, 0.7, p)))
    U.uLampC.value.fromArray(L.lamp).multiplyScalar(breathe * lerp(1, 0.8, rest))
    U.uTower.value.set(smooth(0.415, 0.45, p) * lerp(1, 0.45, smooth(0.56, 0.75, p)), smooth(0.495, 0.53, p) * lerp(1, 0.45, smooth(0.62, 0.8, p)))
    const near = (y, s) => Math.exp(-(((at.y - y - 1) / s) ** 2)) * (Math.hypot(at.x, at.z) < HALF ? 1 : 0.25)
    U.uLevel.value.set(near(TOP[0], 3), near(TOP[1], 3), Math.max(near(TOP[2], 3), ember * 1.2), near(TOP[3], 3))

    // the ring at SAFETY CHECK closes for each pass
    const grip = Math.max(bump(p, 0.125, 0.19, 0.205, 0.27), bump(p, 0.545, 0.612, 0.64, 0.71))
    const rr = lerp(6.3, HOLE[1] + 0.25, grip)
    ring.scale.set(rr, 1, rr)
    ring.position.y = TOP[1] + 0.42
    U.uRing.value.set(rr, 0, (0.12 + 1.5 * grip) * (dark ? 1 : 0.4))

    U.uRipple.value.set(smooth(0.86, 1.1, p) * 9, 0.05 * bump(p, 0.84, 0.88, 0.9, 1))
    U.uTime.value = time
    aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
  }

  function render(rend, ctx, target) {
    const time = ctx.reduced ? 0 : ctx.time, a = rend.getClearAlpha()
    rend.setClearAlpha(0)
    post.render(rend, scene, camera, target ?? null, name === 'dark'
      ? { time, region, back: ink, bloom: 0.5, grain: 0.05, exposure: 1.15 }
      : { time, region, back: ink, paper, grain: 0.02, exposure: 0.62 })
    rend.setClearAlpha(a)
  }

  // ---------------------------------------------------------------- warm up, for the target the scene is drawn into
  setTheme(theme)
  resize(size.w, size.h)
  update({ p: 0.6, time: 0, pointer: { sx: 0, sy: 0 } })
  floor.visible = true
  await post.compile(renderer, scene, camera)
  floor.visible = name === 'light'
  await pause()

  return {
    scene, camera, animated: true, update, resize, render, setTheme,
    warm: async () => {}, // everything is compiled above
    dispose() { for (const o of own) o.dispose() },
  }
}
