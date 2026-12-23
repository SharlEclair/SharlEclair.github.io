/**
 * ?sql=switchyard-3d  "Switchyard": a rail yard at night, after rain. A pulse of light runs the rails, waits at a red signal
 * because the points ahead lead to a dead end, the blades slide over by themselves, the signal clears and it runs out into the mist.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time (mist drift only) and the pointer.
 * Geometry and layout live in switchyard3d-geo.js, shaders in -glsl.js, baked textures in -tex.js, the post stack in -post.js.
 */
import { buildSolids, buildGround, routeX, TOE, SIGNAL, THROW } from './switchyard3d-geo.js'
import { bakeBallast, bakeNoise, pause } from './switchyard3d-tex.js'
import * as SL from './switchyard3d-glsl.js'
import { createYardPost } from './switchyard3d-post.js'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

/** Monotone cubic through [p, value] keys: no overshoot, and flat keys really hold still. */
function track(keys) {
  const n = keys.length, d = [], m = []
  for (let i = 0; i < n - 1; i += 1) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]))
  for (let i = 0; i < n; i += 1) {
    const a = d[i - 1], b = d[i]
    m.push(a == null ? b : b == null ? a * 0.5 : a * b <= 0 ? 0 : (2 * a * b) / (a + b))
  }
  return (p) => {
    if (p <= keys[0][0]) return keys[0][1]
    for (let i = 0; i < n - 1; i += 1) if (p <= keys[i + 1][0]) {
      const h = keys[i + 1][0] - keys[i][0], t = (p - keys[i][0]) / h, t2 = t * t, t3 = t2 * t
      return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1]
    }
    return keys[n - 1][1]
  }
}

const HEAD = track([[0, -13.2], [0.2, -2.4], [0.36, 8], [0.46, 10.5], [0.655, 10.5], [0.72, 13.4], [0.84, 26], [1, 56]])
const CAM_D = track([[0, -20.6], [0.2, -11], [0.36, 0], [0.5, 4], [0.66, 4.6], [1, 5.2]])
const CAM_Y = track([[0, 0.66], [0.2, 0.8], [0.4, 1.5], [0.52, 1.8], [0.68, 1.8], [1, 1.62]])
const CAM_X = track([[0, -1.25], [0.3, -1.2], [0.5, -0.9], [0.7, -0.9], [1, -0.95]])

const THEMES = {
  dark: {
    paper: 0, fogCol: [0.02, 0.029, 0.043], fogTop: [0.0095, 0.0098, 0.0125], fog: [0.013, 3.2, 0.03, 9], glow: [0.26, 0.16, 0.62], amb: [0.05, 0.062, 0.085], ambLow: [0.012, 0.014, 0.018],
    pulse: [1, 0.72, 0.42], red: [1, 0.022, 0.012], green: [0.04, 1, 0.26], hot: [4.6, 2.9, 1.4], trace: [1.5, 0.5, 0.1],
    solid: [1, 1.6, 3.4], ground: [0.1, 0.098, 0.096], reflect: 1, key: [0.09, 0.125, 0.18], wet: 0.12, ridge: 0.45, lamps: 1, lens: 1.5,
  },
  light: {
    paper: 1, fogCol: [0.807, 0.791, 0.708], fogTop: [0.807, 0.791, 0.708], fog: [0.045, 5, 0.02, 9], glow: [1, 0.16, 1], amb: [0.95, 0.94, 0.9], ambLow: [0.4, 0.39, 0.37],
    pulse: [1, 0.36, 0.05], red: [0.83, 0.03, 0.02], green: [0.0, 0.42, 0.13], hot: [1, 0.3, 0.02], trace: [0.8, 0.3, 0.05],
    solid: [1.5, 0.35, 0.5], ground: [0.52, 0.5, 0.45], reflect: 0.5, key: [0.25, 0.24, 0.22], wet: 0.05, ridge: 0.1, lamps: 0, lens: 1,
  },
}

export async function createScene({ THREE, renderer, size, theme = 'dark' }) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 1.6, 0.1, 600)
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  const noise = await bakeNoise(THREE)
  const stone = await bakeBallast(THREE, aniso)
  const solids = await buildSolids(THREE)
  await pause()
  const ground = buildGround(THREE)
  await pause()

  const V3 = () => ({ value: new THREE.Vector3() }), F = (value = 0) => ({ value })
  const shared = {
    uNoise: F(noise), uPulseA: V3(), uPulseB: V3(), uPulseC: V3(), uSigP: V3(), uSigC: V3(), uFogCol: V3(), uFogTop: V3(), uAmb: V3(), uAmbLow: V3(), uKeyC: V3(), uKeyD: { value: new THREE.Vector3(0.42, 0.3, -0.86).normalize() }, uWet: F(),
    uFog: F(new THREE.Vector4()), uGlow: V3(), uCopy: F(), uPaper: F(), uTime: F(), uHot: V3(), uTrace: V3(), uGlint: V3(), uSolid: V3(), uGround: V3(), uHead: F(new THREE.Vector4()),
    uTrk: F([0, 1, 2, 3].map(() => new THREE.Vector3())), uSlide: F(), uStone: F(stone), uRidge: F(), uUnproj: F(new THREE.Matrix4()), uPx: F(new THREE.Vector2()), uGain: F(1), uMist: F(), uRes: F(new THREE.Vector2()),
  }
  const mat = (vertexShader, fragmentShader, extra = {}, opts = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...shared, ...extra }, ...opts })
  const add = (geo, material, order) => { const m = new THREE.Mesh(geo, material); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m }

  add(solids, mat(SL.SOLID_VERT, SL.SOLID_FRAG), 0)
  const lamp = (y) => {
    const u = { uLamp: V3(), uOn: F() }
    add(new THREE.CircleGeometry(0.145, 32), mat(SL.LENS_VERT, SL.LENS_FRAG, u), 1).position.set(SIGNAL.x, y, -SIGNAL.d + 0.035)
    return u
  }
  const red = lamp(SIGNAL.red), green = lamp(SIGNAL.green)
  add(ground, mat(SL.GROUND_VERT, SL.GROUND_FRAG), 2)
  add(new THREE.PlaneGeometry(2, 2), mat(SL.SKY_VERT, SL.SKY_FRAG, {}, { depthWrite: false }), 3)

  // Yard lights a long way off: x, y, d, size, warm
  const far = [[-31, 9, 150, 2.4, 0], [-13, 8.5, 190, 1.6, 0], [3, 9, 240, 1.4, 1], [17, 8.6, 175, 1.9, 0], [27, 9, 128, 2.6, 0], [41, 8.4, 160, 1.8, 1], [52, 9, 200, 1.7, 0], [-48, 9, 170, 2, 1], [11, 3.2, 260, 1, 0], [33, 3, 230, 1, 1]]
  const lg = new THREE.InstancedBufferGeometry()
  lg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  lg.setIndex([0, 1, 2, 0, 2, 3])
  lg.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(far.flatMap((l) => l.slice(0, 4))), 4))
  lg.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(far.flatMap((l) => (l[4] ? [0.3, 0.17, 0.07] : [0.16, 0.22, 0.32]))), 3))
  lg.instanceCount = far.length
  const lamps = add(lg, mat(SL.LAMPS_VERT, SL.LAMPS_FRAG, {}, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 4)

  const post = createYardPost(THREE)
  const mistRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false })
  const mistScene = new THREE.Scene()
  mistScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(SL.SKY_VERT, SL.MIST_FRAG, {}, { depthTest: false, depthWrite: false })))
  mistScene.children[0].frustumCulled = false
  shared.uMist.value = mistRT.texture
  let T = THEMES.dark
  function setTheme(name) {
    T = THEMES[name] ?? THEMES.dark
    shared.uFogCol.value.fromArray(T.fogCol); shared.uFogTop.value.fromArray(T.fogTop); shared.uAmb.value.fromArray(T.amb); shared.uAmbLow.value.fromArray(T.ambLow)
    shared.uKeyC.value.fromArray(T.key); shared.uWet.value = T.wet
    shared.uFog.value.fromArray(T.fog); shared.uGlow.value.fromArray(T.glow); shared.uPaper.value = T.paper; shared.uHot.value.fromArray(T.hot); shared.uTrace.value.fromArray(T.trace)
    shared.uSolid.value.fromArray(T.solid); shared.uGround.value.fromArray(T.ground); shared.uRidge.value = T.ridge
    red.uLamp.value.fromArray(T.red).multiplyScalar(T.lens); green.uLamp.value.fromArray(T.green).multiplyScalar(T.lens * 0.8)
    lamps.visible = T.lamps > 0
  }

  let wide = 1
  function resize(w, h, dpr = 1) {
    camera.aspect = w / h
    wide = smooth(0.75, 1.35, camera.aspect)
    shared.uCopy.value = wide
    shared.uPx.value.set(1 / (w * dpr), 1 / (h * dpr))
  }

  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 0 : ctx.time
    const px = ctx.reduced ? 0 : ctx.pointer.sx, py = ctx.reduced ? 0 : ctx.pointer.sy

    // ---- camera: a shifted lens keeps the mast upright while the vanishing point sits clear of the copy
    camera.fov = lerp(56, 40, wide)
    camera.position.set(CAM_X(p) + lerp(0.72 * (1 - smooth(0.2, 0.5, p)), 0, wide) + px * 0.09, CAM_Y(p) + py * 0.04, -CAM_D(p) + lerp(-0.6, 0, wide))
    camera.rotation.set(0, lerp(0, -0.025, smooth(0.6, 1, p)) - px * 0.006, 0)
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] = -lerp(0.1, 0.27, wide)
    camera.projectionMatrix.elements[9] = -lerp(0.36, lerp(0.2, 0.14, smooth(0, 0.4, p)), wide)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    shared.uUnproj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)

    // ---- pulse
    const d = HEAD(p), speed = clamp((HEAD(p + 0.004) - HEAD(p - 0.004)) / 0.6), len = lerp(0.35, 1.7, speed)
    const y = 0.33
    shared.uPulseA.value.set(routeX(d - len), y, -(d - len))
    shared.uPulseB.value.set(routeX(d), y, -d)
    shared.uPulseC.value.fromArray(T.pulse).multiplyScalar(lerp(1.1, 1, speed) * 1.3 * (1 + 4 * smooth(0.72, 1, p)))
    shared.uHead.value.set(d, 11, 0.5, T.reflect)
    const K = shared.uTrk.value
    K[0].set(d, 1, lerp(11, 40, smooth(0.68, 1, p))); K[1].set(d, 1, 40)
    // The feeders carry a fainter light that reaches the main line just behind the pulse
    K[2].set(lerp(-30, -8, smooth(0, 0.13, p)), 0.4 * smooth(0, 0.05, p) * (1 - smooth(0.1, 0.24, p)), 5)
    K[3].set(lerp(-26, 2, smooth(0.04, 0.28, p)), 0.4 * smooth(0.04, 0.1, p) * (1 - smooth(0.24, 0.36, p)), 5)

    // ---- signal and points
    const throwT = smooth(0.52, 0.605, p), stop = 1 - smooth(0.605, 0.625, p), go = smooth(0.63, 0.665, p)
    shared.uSlide.value = -THROW * throwT
    red.uOn.value = stop; green.uOn.value = go
    const lit = stop > 0 ? stop * lerp(0.4, 1, smooth(0.12, 0.4, p)) : go * 0.3
    shared.uSigP.value.set(SIGNAL.x, stop > 0 ? SIGNAL.red : SIGNAL.green, -SIGNAL.d + 0.12)
    shared.uSigC.value.fromArray(stop > 0 ? T.red : T.green).multiplyScalar(lit * 9)
    const glint = smooth(0.38, 0.46, p) * (1 - smooth(0.62, 0.72, p))
    shared.uGlint.value.set(0.5, 0.02, 0.012).multiplyScalar(glint)
    shared.uTime.value = time
  }

  function render(rend, ctx, target) {
    post.render(rend, scene, camera, target ?? null, { time: ctx?.reduced ? 0 : ctx?.time ?? 0, paper: T.paper > 0, before: (w, h) => {
      mistRT.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
      shared.uRes.value.set(1 / w, 1 / h)
      rend.setRenderTarget(mistRT)
      rend.render(mistScene, camera)
    } })
    stats.drawCalls = scene.children.length; stats.triangles = tris
  }

  function dispose() {
    scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
    mistScene.children[0].geometry.dispose(); mistScene.children[0].material.dispose()
    noise.dispose(); stone.dispose(); mistRT.dispose(); post.dispose()
  }

  const tris = scene.children.reduce((s, m) => s + ((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3) * (m.geometry.instanceCount > 0 && m.geometry.isInstancedBufferGeometry ? m.geometry.instanceCount : 1), 0)
  const stats = { drawCalls: 0, triangles: tris }
  setTheme(theme)
  resize(size?.w > 1 ? size.w : 1440, size?.h > 1 ? size.h : 900, size?.dpr)
  // Link everything in parallel, then draw every piece once into a tiny linear target (programs are keyed on the output they are
  // built for), one per slice: first use and uploads would otherwise land together in the first frame
  const bound = renderer.getRenderTarget(), tiny = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })
  renderer.setRenderTarget(tiny)
  await Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(mistScene, camera), post.link(renderer)])
  const warm = async (sc) => {
    const all = [...sc.children]
    for (const m of all) {
      const shown = all.map((o) => o.visible)
      for (const o of all) o.visible = o === m
      renderer.setRenderTarget(tiny)
      renderer.render(sc, camera)
      all.forEach((o, i) => { o.visible = shown[i] })
      await pause()
    }
  }
  await warm(scene)
  await warm(mistScene)
  renderer.setRenderTarget(bound)
  tiny.dispose()
  await post.warm(renderer)

  return { scene, camera, animated: true, setTheme, update, resize, render, dispose, stats }
}
