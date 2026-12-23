/**
 * ?sql=tumbler-3d  "Tumbler": macro product shot of a cutaway pin tumbler lock.
 * A brass key slides in and lifts five pins; the fourth stands proud of the shear line and the plug will not turn. A line of heat
 * runs along the notch, the metal re-forms, the pin drops flush, and the plug rolls its row of pins toward the viewer while
 * warm light leaves the keyway. It stands for a tool that writes a query, is blocked, repairs it and runs.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time and the pointer.
 * Geometry: tumbler3d-parts.js. Studio, metals, glow: tumbler3d-look.js. Output: tumbler3d-post.js.
 */
import * as P from './tumbler3d-parts.js'
import { makeStudio, makeMarks, makeMetals, glowMaterial } from './tumbler3d-look.js'
import { createPost } from './tumbler3d-post.js'

const RAD = Math.PI / 180
const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const seg = (p, a, b) => clamp((p - a) / (b - a))
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const smooth = (a, b, p) => { const t = seg(p, a, b); return t * t * (3 - 2 * t) }
const bump = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p))
const pause = () => new Promise((r) => setTimeout(r))

const TRAVEL = 5.15
const TURN = 54 * RAD
const N = P.PIN_U.length
const STUCK_X = -P.PIN_U[P.STUCK]

// Camera keys: p, target x y, azimuth, elevation (degrees), frame height at the target (world units), screen anchor x y, roll
const WIDE = [
  [0.0, 0.1, 0.72, 42, 17, 7.2, 0.71, 0.53, 5],
  [0.28, -1.3, 0.75, 42, 15, 6.7, 0.69, 0.52, 5],
  [0.47, -3.35, 0.75, 18, 12, 3.8, 0.69, 0.5, 4],
  [0.63, -3.5, 0.75, 15, 13, 3.5, 0.69, 0.5, 4],
  [0.81, -1.3, 0.75, 45, 18, 6.9, 0.675, 0.52, 5],
  [1.0, -1.25, 0.72, 50, 20, 6.8, 0.675, 0.52, 5],
]
const TALL = [
  [0.0, -0.4, 0.7, 42, 17, 14.5, 0.5, 0.31, 6],
  [0.28, -1.3, 0.7, 42, 15, 14.5, 0.5, 0.31, 6],
  [0.47, -3.35, 0.75, 18, 12, 7.6, 0.5, 0.32, 4],
  [0.63, -3.5, 0.75, 15, 13, 7.2, 0.5, 0.32, 4],
  [0.81, -1.3, 0.7, 45, 19, 14, 0.5, 0.32, 6],
  [1.0, -1.2, 0.7, 49, 20, 14, 0.5, 0.32, 6],
]
/** Cubic Hermite through the keys, so the camera never stops at one. Tangents are flat at both ends. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h)
  const slope = (k, c) => (k === 0 || k === keys.length - 1 ? 0 : (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0]))
  const t2 = t * t, t3 = t2 * t
  for (let c = 1; c < a.length; c += 1) {
    out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1, c)
  }
  return out
}

const AMBER = [1.0, 0.36, 0.05]
const GREEN = [0.04, 0.88, 0.26] // #38f58a, linear
const WARM = [1.0, 0.62, 0.26]

export async function createScene({ THREE, renderer, size, theme }) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(20, 1, 1, 80)
  const own = []
  const keep = (x) => { own.push(x); return x }

  const marks = await makeMarks(THREE)
  keep(marks.normal); keep(marks.rough)
  await pause()
  const mat = makeMetals(THREE, marks)
  mat.all.forEach(keep)
  const parts = P.makeParts(THREE)
  const mesh = (g, m, parent) => { const o = new THREE.Mesh(keep(g), m); o.frustumCulled = false; parent.add(o); return o }

  // ---------------------------------------------------------------- lock
  const lock = new THREE.Group(), core = new THREE.Group()
  scene.add(lock)
  lock.add(core)
  mesh(await parts.housing(), mat.body, lock)
  await pause()
  mesh(await parts.plug(), mat.plug, core)
  await pause()
  const pins = P.PIN_U.map((u, i) => { const o = mesh(parts.keyPin(i), mat.pin, core); o.position.x = -u; return o })
  const many = (g, m, n = N) => { const o = new THREE.InstancedMesh(keep(g), m, n); o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lock.add(keep(o)); return o }
  const drivers = many(parts.driver(), mat.steel)
  const caps = many(parts.cap(), mat.cap)
  const springGeo = parts.spring()
  const springLen = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage)
  springGeo.setAttribute('aLen', springLen)
  const springs = many(springGeo, mat.spring)
  const m4 = new THREE.Matrix4()
  P.PIN_U.forEach((u, i) => caps.setMatrixAt(i, m4.makeTranslation(-u, 0, 0)))
  const screws = many(parts.screw(), mat.steel, 2)
  ;[1.62, 2.62].forEach((y, i) => screws.setMatrixAt(i, m4.makeTranslation(-0.78, y, 0)))
  await pause()
  const { blade, bow, heal } = parts.makeKey()
  const key = new THREE.Group()
  core.add(key)
  mesh(blade, mat.key, key)
  mesh(bow, mat.key, key)
  await pause()

  // ---------------------------------------------------------------- light
  const rim = new THREE.DirectionalLight(0xffb070, 1)
  rim.position.set(3, 7, -9)
  const fill = new THREE.DirectionalLight(0xa9c4ff, 1)
  fill.position.set(-5, 3, 8)
  const spark = new THREE.PointLight(0xffffff, 0, 0, 2)
  scene.add(rim, rim.target, fill, fill.target, spark)

  const quad = (w, h, m, parent) => { const o = mesh(new THREE.PlaneGeometry(w, h), keep(m), parent); return o }
  // the hairline gap between plug and housing: uK is the front of light running down it
  const L = 4.5
  const shear = quad(L, 0.07, glowMaterial(THREE, `
    float x = 1.0 - vUv.x; float core = exp(-pow((vUv.y - 0.5) * 7.0, 2.0));
    a = core * smoothstep(uK, uK - 0.12, x) * (0.55 + 0.45 * smoothstep(0.5, 0.0, x));`), lock)
  shear.position.set(-0.42 - L / 2, 1.0, -0.012)
  // light inside the keyway, behind the blade
  const well = quad(4.5, 1.16, glowMaterial(THREE, 'a = pow(max(vUv.x, 0.0), 2.2) * (0.35 + 0.65 * smoothstep(1.0, 0.2, abs(vUv.y * 2.0 - 1.0)));'), core)
  well.position.set(-0.42 - 2.25, -0.185, -0.14)
  const mouth = quad(0.34, 1.21, glowMaterial(THREE, 'a = 1.0;'), core)
  mouth.rotation.y = Math.PI / 2
  mouth.position.set(0.03, -0.19, 0)
  // the shaft of light: a soft fan on each side of the key, widening out of the keyway
  const beamGeo = new THREE.BufferGeometry()
  const bp = [], bu = [], bi = []
  for (const z of [0.165, -0.165]) {
    const o = bp.length / 3
    for (let i = 0; i <= 8; i += 1) {
      const v = i / 8, y = lerp(-0.8, 0.42, v)
      bp.push(0.12, y, z, 3.9, -0.19 + (y + 0.19) * 2.7, z * 3.2)
      bu.push(v, 0, v, 1)
      if (i < 8) bi.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2)
    }
  }
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3))
  beamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2))
  beamGeo.setIndex(bi)
  const beam = mesh(beamGeo, keep(glowMaterial(THREE, `
    float s = vUv.x * 9.0;
    float rays = 0.6 + 0.25 * sin(s * 2.1 + uK) + 0.15 * sin(s * 4.7 - uK * 1.7);
    float side = vUv.x * (1.0 - vUv.x) * 4.0;
    a = pow(max(0.0, 1.0 - vUv.y), 2.2) * side * side * rays;`)), core)
  const halo = quad(1, 1, glowMaterial(THREE, 'float d = length(vUv - 0.5) * 2.0; a = pow(max(0.0, 1.0 - d), 3.0);'), scene)
  halo.material.depthTest = false
  halo.renderOrder = 5

  const shadow = quad(13, 9, new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; void main() { vec2 q = (vUv - 0.5) * 2.0; float d = length(q); gl_FragColor = vec4(vec3(0.08, 0.07, 0.05), 0.42 * pow(max(0.0, 1.0 - d), 1.8)); }',
    transparent: true, depthWrite: false,
  }), scene)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(-1.6, -2.1, -0.4)

  for (const m of [well, mouth, beam]) m.material.uniforms.uColor.value.setRGB(...WARM)

  // dust: the whole drift is in the vertex shader
  const DUST = 70
  const dustGeo = keep(new THREE.BufferGeometry())
  const dp = new Float32Array(DUST * 3), ds = new Float32Array(DUST * 2)
  let seed = 11
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let i = 0; i < DUST; i += 1) { dp.set([rnd(), rnd(), rnd()], i * 3); ds.set([rnd(), rnd()], i * 2) }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3))
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(ds, 2))
  const dustMat = keep(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uAmp: { value: 1 } },
    vertexShader: `attribute vec2 aSeed; uniform float uTime; uniform float uPx; varying float vA;
      void main() {
        vec3 q = fract(position + uTime * vec3(0.006, 0.004 + 0.004 * aSeed.x, 0.003));
        vec3 e = smoothstep(0.0, 0.15, q) * smoothstep(1.0, 0.85, q);
        vA = e.x * e.y * e.z * (0.35 + 0.65 * aSeed.y) * (0.75 + 0.25 * sin(uTime * (0.3 + aSeed.x) + aSeed.y * 40.0));
        vec4 mv = modelViewMatrix * vec4(vec3(-6.5, -2.0, -2.5) + q * vec3(9.5, 6.0, 7.0), 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uPx * (0.012 + 0.03 * aSeed.x * aSeed.x) / -mv.z;
      }`,
    fragmentShader: `varying float vA; uniform float uAmp;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.8, 0.56) * uAmp * vA * pow(max(0.0, 1.0 - d), 2.0), 0.0); }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }))
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.frustumCulled = false
  scene.add(dust)

  // ---------------------------------------------------------------- theme
  const studios = {}
  const ink = new THREE.Color()
  const paper = new THREE.Color('#e8e6db')
  const post = keep(createPost(THREE))
  let name = 'dark'
  function setTheme(next) {
    name = next === 'light' ? 'light' : 'dark'
    const dark = name === 'dark'
    studios[name] ??= keep(makeStudio(THREE, name))
    scene.environment = studios[name]
    scene.background = dark ? ink : null
    mat.setTheme(name)
    rim.intensity = dark ? 3.4 : 1.6
    rim.color.set(dark ? 0xffa45c : 0xfff1dc)
    fill.intensity = dark ? 0.35 : 1.4
    fill.color.set(dark ? 0x9fbcff : 0xffffff)
    dust.visible = dark
    shadow.visible = !dark
  }

  // ---------------------------------------------------------------- frame
  let aspect = 1, px = 1, region = [0, 0, 1, 1] // left, top, right, bottom of the drawn part of the frame
  function resize(w, h, dpr = 1) {
    aspect = w / h
    px = h * dpr
    region = aspect > 1.3 ? [0.3, 0, 1, 1] : [0, 0, 1, aspect < 0.8 ? 0.68 : 1]
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }

  const wide = [], tall = [], cam = []
  const T = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  function aim(p, sx, sy) {
    track(WIDE, p, wide)
    track(TALL, p, tall)
    const k = smooth(0.75, 1.45, aspect)
    for (let c = 1; c < wide.length; c += 1) cam[c] = lerp(tall[c], wide[c], k)
    const [, tx, ty, az, el, H, ax, ay, roll] = cam
    const a = (az + sx * 1.6) * RAD, e = (el - sy * 1.2) * RAD
    dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    const dist = H / (2 * Math.tan((camera.fov * RAD) / 2))
    T.set(tx, ty, 0)
    camera.position.copy(T).addScaledVector(dir, dist)
    camera.up.set(0, 1, 0)
    camera.lookAt(T)
    camera.rotateZ(roll * RAD)
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    camera.position.addScaledVector(right, -(ax - 0.5) * H * aspect).addScaledVector(up, (ay - 0.5) * H)
    dustMat.uniforms.uPx.value = px / Math.tan((camera.fov * RAD) / 2)
  }

  const mix3 = (c, a, b, t, k = 1) => c.setRGB(lerp(a[0], b[0], t) * k, lerp(a[1], b[1], t) * k, lerp(a[2], b[2], t) * k)
  const at = new THREE.Vector3()

  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p)
    const time = ctx.reduced ? 6 : ctx.time
    const dark = name === 'dark'

    const slide = TRAVEL * (1 - ease(seg(p, -0.06, 0.3)))
    const scan = lerp(0, 1, ease(seg(p, 0.46, 0.65)))
    const turn = ease(seg(p, 0.69, 0.94))
    // two tries against the stuck pin
    const balk = bump(p, 0.32, 0.355, 0.365, 0.39) * 1.5 + bump(p, 0.4, 0.425, 0.432, 0.46) * 1.0
    const heat = bump(p, 0.45, 0.5, 0.62, 0.7)
    const caught = bump(p, 0.31, 0.37, 0.6, 0.66)
    const clear = bump(p, 0.62, 0.68, 0.74, 0.86)
    const open = smooth(0.72, 0.96, p)

    key.position.x = slide
    heal(scan)
    core.rotation.x = balk * RAD + turn * TURN
    mat.heat.uScan.value = P.scanU(scan)
    mat.heat.uHeat.value = heat

    for (let i = 0; i < N; i += 1) {
      const y = P.pinY(i, slide, scan), top = y + P.PIN_LEN[i]
      pins[i].position.y = y
      drivers.setMatrixAt(i, m4.makeTranslation(-P.PIN_U[i], Math.max(top, turn > 0 ? P.SHEAR : -9), 0))
      const base = top + P.DRIVER + 0.025
      springs.setMatrixAt(i, m4.makeTranslation(-P.PIN_U[i], base, 0))
      springLen.setX(i, P.SPRING_TOP - 0.03 - base)
    }
    drivers.instanceMatrix.needsUpdate = springs.instanceMatrix.needsUpdate = springLen.needsUpdate = true

    // one point light does every accent; it only moves while it is dark
    const breathe = 1 + 0.06 * Math.sin(time * 1.7) + 0.04 * Math.sin(time * 2.9)
    if (p < 0.69) {
      const heatX = -P.scanU(scan)
      at.set(lerp(STUCK_X, heatX, heat * 0.8), lerp(1.02, P.edgeY(-heatX, scan), heat), 0.42)
      spark.position.copy(at)
      mix3(spark.color, AMBER, GREEN, smooth(0.63, 0.67, p))
      spark.intensity = (caught * 0.9 + heat * 1.3 + bump(p, 0.62, 0.65, 0.66, 0.69) * 0.8) * breathe * (dark ? 1 : 0.8)
    } else {
      spark.position.set(0.95, -0.2, 0.55).applyAxisAngle(right.set(1, 0, 0), core.rotation.x)
      spark.color.setRGB(...WARM)
      spark.intensity = open * 1.05 * breathe * (dark ? 1 : 0.7)
    }
    if (p < 0.72) { halo.position.set(STUCK_X, 1.01, 0.2); halo.scale.set(1.7, 0.6, 1) }
    else { halo.position.set(0.2, -0.19 * Math.cos(core.rotation.x), -0.19 * Math.sin(core.rotation.x)); halo.scale.set(3.4, 3.4, 1) }
    p < 0.72 ? mix3(halo.material.uniforms.uColor.value, AMBER, GREEN, smooth(0.62, 0.67, p)) : halo.material.uniforms.uColor.value.setRGB(...WARM)
    halo.material.uniforms.uAmp.value = (p < 0.72 ? caught * 0.7 + bump(p, 0.62, 0.66, 0.68, 0.72) * 0.2 : open * 0.23) * breathe * (dark ? 1 : 0.5)

    mix3(shear.material.uniforms.uColor.value, GREEN, WARM, smooth(0.74, 0.88, p))
    shear.material.uniforms.uK.value = ease(seg(p, 0.63, 0.72)) * 1.15
    shear.material.uniforms.uAmp.value = (clear * 1.5 + open * 1.1) * (dark ? 1 : 0.8)
    well.material.uniforms.uAmp.value = open * 2.4 * breathe
    mouth.material.uniforms.uAmp.value = open * 3.4 * breathe
    beam.material.uniforms.uAmp.value = open * 0.36 * breathe
    beam.material.uniforms.uK.value = time * 0.12
    mat.spill.value.setRGB(...WARM).multiplyScalar(open * 0.75 * breathe)

    dustMat.uniforms.uTime.value = time
    dustMat.uniforms.uAmp.value = 0.5 + 0.4 * open
    // the softboxes slide a little with the scroll, so highlights travel along the bevels
    scene.environmentRotation.y = lerp(-14, 16, p) * RAD
    aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
    halo.quaternion.copy(camera.quaternion)
  }

  ink.setRGB(0.0092, 0.0092, 0.0104, THREE.LinearSRGBColorSpace)
  function render(rend, ctx, target) {
    const time = ctx.reduced ? 0 : ctx.time
    post.render(rend, scene, camera, target ?? null, name === 'dark'
      ? { time, region, back: ink, bloom: aspect < 0.8 ? 0.28 : 0.42, grain: 0.05, exposure: 1.1 }
      : { time, region, back: ink, paper, grain: 0.02, exposure: 0.8 })
  }

  // ---------------------------------------------------------------- warm up, in the linear target the scene is drawn into
  setTheme(theme)
  resize(size.w, size.h, size.dpr)
  update({ p: 0.6, time: 0, pointer: { sx: 0, sy: 0 } })
  // reading shader logs is a blocking round trip per program, up to 700 ms in total on a busy GPU
  const checks = renderer.debug.checkShaderErrors
  renderer.debug.checkShaderErrors = false
  await post.compile(renderer, scene, camera)
  // first use uploads buffers and textures: one object per task
  const probe = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const drawn = []
  scene.traverse((o) => { if ((o.isMesh || o.isPoints) && o.visible) drawn.push(o) })
  for (const o of drawn) o.visible = false
  for (const o of drawn) {
    o.visible = true
    renderer.setRenderTarget(probe)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    o.visible = false
    await pause()
  }
  for (const o of drawn) o.visible = true
  renderer.debug.checkShaderErrors = checks
  probe.dispose()

  return {
    scene, camera, animated: true, update, resize, render, setTheme,
    dispose() {
      for (const o of own) o.dispose()
    },
  }
}
