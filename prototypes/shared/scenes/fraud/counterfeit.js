/**
 * ?fraud=counterfeit  "Counterfeit": long curved ranks of identical metal cards stand on edge in the dark. A strip of light crosses
 * them and every card answers with the same glint, except one, late and a little warm. The light comes back, that card lifts out and
 * is read slowly; in its engraving there is a patch where the lines do not meet. It is drawn down, the rank closes, the light goes on.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time (idle breath) and the pointer.
 * Geometry: counterfeit-geo.js. Metal, floor and engraving: counterfeit-glsl.js. Output: counterfeit-post.js.
 */
import { cardGeometry, ranksGeometry, PITCH, R0, RANKS, RANK_GAP, W } from './counterfeit-geo.js'
import * as SL from './counterfeit-glsl.js'
import { createPost } from './counterfeit-post.js'

const RAD = Math.PI / 180
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const seg = (p, a, b) => clamp((p - a) / (b - a))
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const smooth = (a, b, p) => { const t = seg(p, a, b); return t * t * (3 - 2 * t) }
const pause = () => new Promise((r) => setTimeout(r))

const ARC = [-0.95, 1.75]

// Camera keys: p, target x y z, azimuth, elevation (degrees), frame height at the target, screen anchor x y, roll
const WIDE = [
  [0.0, 0.5, 0.62, -0.1, -41, 18, 4.9, 0.7, 0.48, 0],
  [0.24, 0.15, 0.66, -0.3, -38, 17, 4.3, 0.7, 0.49, 0],
  [0.5, 0.1, 0.8, -0.3, -34, 15, 4.1, 0.7, 0.55, 0],
  [0.7, 0.3, 0.7, -0.6, -36, 18, 4.8, 0.7, 0.53, 0],
  [1.0, 1.1, 0.5, -2.3, -42, 25, 7.0, 0.7, 0.47, 0],
]
const TALL = [
  [0.0, 0.45, 0.6, 0.0, -41, 19, 7.8, 0.5, 0.32, 0],
  [0.24, 0.1, 0.65, -0.1, -38, 17, 7.0, 0.5, 0.3, 0],
  [0.5, 0.2, 0.8, -0.3, -35, 16, 7.0, 0.5, 0.33, 0],
  [0.7, 0.4, 0.7, -0.8, -36, 18, 7.6, 0.5, 0.32, 0],
  [1.0, 0.9, 0.5, -2.7, -42, 26, 10.6, 0.5, 0.33, 0],
]
// where the strip of light is, as an angle around the ranks
const SWEEP = [[0, -0.13], [0.12, 0.05], [0.225, 0.26], [0.34, 0.03], [0.62, 0.03], [0.76, 0.12], [1, 0.4]]

/** Cubic Hermite through keyed rows, flat at both ends. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h), t2 = t * t, t3 = t2 * t
  for (let c = 1; c < a.length; c += 1) {
    const slope = (k) => {
      if (k === 0 || k === keys.length - 1) return 0
      const l = (keys[k][c] - keys[k - 1][c]) / (keys[k][0] - keys[k - 1][0]), r = (keys[k + 1][c] - keys[k][c]) / (keys[k + 1][0] - keys[k][0])
      return l * r <= 0 ? 0 : (2 * l * r) / (l + r)
    }
    out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1)
  }
  return out
}

// Lobes: longitude (0 = +z, 90 = +x), latitude, tightness, r, g, b
const LOOK = {
  dark: {
    back: '#08080a', metal: [0.52, 0.535, 0.56], ink: 1.9, chip: [0.95, 0.74, 0.48], sky: [0.05, 0.055, 0.063], low: [0.004, 0.004, 0.005],
    lobes: [[150, 26, 14, 0.36, 0.385, 0.43], [-100, 12, 9, 0.12, 0.13, 0.15], [40, 62, 10, 0.22, 0.23, 0.25], [205, 14, 40, 0.5, 0.42, 0.33]],
    strip: [3.1, 2.55, 1.95], late: [4.4, 1.95, 0.6], pool: [0.075, 0.062, 0.048], key: [0.56, 0.485, 0.39], scan: [1.5, 1.1, 0.68], ember: [1.45, 0.045, 0.01],
    fog: [8.5, 19], exposure: 1, bloom: 0.55, grain: 0.05,
  },
  light: {
    back: '#e8e6db', metal: [0.8, 0.8, 0.785], ink: -0.68, chip: [0.86, 0.68, 0.42], sky: [0.95, 0.95, 0.94], low: [0.42, 0.41, 0.385],
    lobes: [[150, 26, 12, 0.3, 0.3, 0.28], [-100, 8, 6, -0.5, -0.49, -0.47], [40, 62, 8, 0.3, 0.3, 0.3], [20, 8, 9, -0.42, -0.41, -0.39]],
    strip: [1.45, 1.36, 1.2], late: [2.3, 1.15, 0.28], pool: [0, 0, 0], key: [0.42, 0.405, 0.38], scan: [1.0, 0.62, 0.22], ember: [0.66, 0.05, 0.018],
    fog: [10, 21], exposure: 1, bloom: 0, grain: 0.02,
  },
}

export async function createScene({ THREE, renderer, size, theme }) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 60)
  const F = (value) => ({ value }), V3 = () => F(new THREE.Vector3())
  const u = {
    uCam: V3(), uStrip: F(new THREE.Vector4(0, 1.6, 1.9, 0)), uStripC: V3(), uLobeD: F([0, 1, 2, 3].map(() => new THREE.Vector4())), uLobeC: F([0, 1, 2, 3].map(() => new THREE.Vector3())),
    uSky: V3(), uLow: V3(), uMetal: V3(), uBack: F(new THREE.Color()), uPaper: F(0), uAmb: F(1), uFocus: F(new THREE.Vector4()), uFog: F(new THREE.Vector4()), uPool: V3(),
    uPitch: F(PITCH), uR0: F(R0), uGapR: F(RANK_GAP), uRanks: F(RANKS), uSun: V3(), uArc: F(new THREE.Vector2(...ARC)), uClose: F(0), uWave: F(0), uLift: F(0), uLateC: V3(),
  }
  const h = {
    uStrip: F(new THREE.Vector4()), uStripC: V3(), uRot: F(new THREE.Matrix3()), uFree: F(0), uDim: F(1), uScan: F(0), uScanA: F(0), uEmber: F(0),
    uKeyA: F(new THREE.Vector4()), uKeyB: F(new THREE.Vector4()), uKeyC: V3(), uScanC: V3(), uEmberC: V3(), uChip: V3(), uInk: F(0), uMark: F(0), uLate: F(0),
  }
  const mat = (vertexShader, fragmentShader, extra, opts) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...u, ...extra }, ...opts })
  const add = (geo, m, order) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o }

  const ranksGeo = ranksGeometry(THREE, ARC, [-6, 7])
  await pause()
  add(ranksGeo, mat(SL.RANK_VERT, SL.RANK_FRAG, { uMirror: F(1) }), 1)
  // only the outer rank has open floor in front of it
  const mirror = add(ranksGeometry(THREE, ARC, [-6, 7], 1), mat(SL.RANK_VERT, SL.RANK_FRAG, { uMirror: F(-1) }, { side: THREE.BackSide }), 2)
  const floor = add(new THREE.PlaneGeometry(60, 60), mat(SL.FLOOR_VERT, SL.FLOOR_FRAG, {}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor, depthWrite: true }), 3)
  floor.rotation.x = -Math.PI / 2
  const hero = add(cardGeometry(THREE, 14), mat(SL.HERO_VERT, SL.HERO_FRAG, h), 0)
  await pause()

  // ---------------------------------------------------------------- theme
  const post = createPost(THREE)
  const back = new THREE.Color()
  let look = LOOK.dark, dark = true
  function setTheme(name) {
    dark = name !== 'light'
    look = dark ? LOOK.dark : LOOK.light
    back.set(look.back)
    u.uBack.value.copy(back)
    u.uPaper.value = dark ? 0 : 1
    for (const [k, v] of [['uMetal', 'metal'], ['uSky', 'sky'], ['uLow', 'low'], ['uPool', 'pool']]) u[k].value.fromArray(look[v])
    for (const [k, v] of [['uChip', 'chip'], ['uKeyC', 'key'], ['uScanC', 'scan'], ['uEmberC', 'ember']]) h[k].value.fromArray(look[v])
    h.uInk.value = look.ink
    look.lobes.forEach(([lon, lat, k, r, g, b], i) => {
      const a = lon * RAD, e = lat * RAD
      u.uLobeD.value[i].set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e), k)
      u.uLobeC.value[i].set(r, g, b)
    })
    u.uSun.value.set(0.86, 0.52, -0.5).multiplyScalar(1 / Math.hypot(0.86, 0.5)) // horizontal length 1, so y is the rise per unit
    scene.background = back.clone()
    if (dark) scene.background.setRGB(0, 0, 0)
    mirror.visible = dark
    floor.material.blending = dark ? THREE.CustomBlending : THREE.NoBlending
  }

  // ---------------------------------------------------------------- frame
  let aspect = 1.6, wide = 1
  const region = [0, 0, 1, 1], fade = [-1, 0, -1, 0]
  function resize(w, h_) {
    aspect = w / h_
    wide = smooth(0.75, 1.4, aspect)
    region[0] = aspect > 1.3 ? 0.36 : 0
    region[3] = aspect < 0.8 ? 0.7 : 1
    fade.splice(0, 4, ...(aspect > 1.3 ? [0.37, 0.46] : [-1, -0.5]), ...(aspect < 0.8 ? [0.31, 0.46] : [-1, -0.5]))
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }

  const a1 = [], a2 = [], cam = [], sw = []
  const T = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3()
  const goal = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), tilt = new THREE.Euler(0, 0, 0, 'YXZ'), m4 = new THREE.Matrix4()
  const tanF = Math.tan((camera.fov * RAD) / 2)

  function aim(p, sx, sy) {
    track(WIDE, p, a1)
    track(TALL, p, a2)
    for (let c = 1; c < a1.length; c += 1) cam[c] = lerp(a2[c], a1[c], wide)
    const [, tx, ty, tz, az, el, H, ax, ay, roll] = cam
    const a = (az + sx * 1.4) * RAD, e = (el - sy * 0.9) * RAD, dist = H / (2 * tanF)
    dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    T.set(tx, ty, tz)
    camera.position.copy(T).addScaledVector(dir, dist)
    camera.up.set(0, 1, 0)
    camera.lookAt(T)
    camera.rotateZ(roll * RAD)
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    fwd.setFromMatrixColumn(camera.matrixWorld, 2).negate()
    camera.position.addScaledVector(right, -(ax - 0.5) * H * aspect).addScaledVector(up, (ay - 0.5) * H)
    camera.updateMatrixWorld()
    u.uCam.value.copy(camera.position)
    return dist
  }

  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 0 : ctx.time
    const dist = aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
    const breathe = 1 + 0.025 * Math.sin(time * 0.9)

    // ---- the strip, and the quiet while the card is read
    const shown = smooth(0.32, 0.46, p) * (1 - smooth(0.66, 0.82, p))
    const s = track(SWEEP, p, sw)[1]
    u.uStrip.value.x = s
    u.uStripC.value.fromArray(look.strip).multiplyScalar(breathe * lerp(1, dark ? 0.42 : 0.6, shown) * lerp(1, 1.15, smooth(0.8, 1, p)))
    u.uAmb.value = lerp(1, dark ? 0.7 : 1, shown)
    u.uClose.value = ease(seg(p, 0.70, 0.86))
    u.uWave.value = p > 0.72 ? (p - 0.72) * 130 : 0

    // ---- the one that answers late
    const lag = lerp(0.062, 0, smooth(0.24, 0.33, p)), s1 = track(SWEEP, Math.max(0, p - lag), sw)[1]
    h.uStrip.value.copy(u.uStrip.value)
    h.uStrip.value.w = R0 * s1
    h.uStripC.value.fromArray(look.strip).lerp(goal.fromArray(look.late), smooth(0.03, 0.13, p)).multiplyScalar(breathe)

    u.uStrip.value.w = h.uStrip.value.w
    u.uLateC.value.copy(h.uStripC.value)

    // ---- the card: up out of the rank, over to us, a slow turn, then down out of the light
    const lift = ease(seg(p, 0.235, 0.37)), move = ease(seg(p, 0.32, 0.49)), fall = ease(seg(p, 0.65, 0.815))
    const share = lerp(0.84, 0.425, wide), D = (W / share / aspect) / (2 * tanF), Hh = 2 * tanF * D
    const gx = lerp(0.5, 0.7, wide), gy = lerp(0.325, 0.5, wide)
    goal.copy(camera.position).addScaledVector(fwd, D).addScaledVector(right, (gx - 0.5) * Hh * aspect).addScaledVector(up, (0.5 - gy) * Hh + 0.012 * Math.sin(time * 0.7) * move)
    u.uLift.value = lift * 1.16 + move * 3
    h.uLate.value = dark ? 0 : 0.6 * smooth(0.12, 0.175, p) * (1 - smooth(0.24, 0.32, p))
    h.uMark.value = smooth(0.24, 0.31, p)
    hero.position.set(0, 0.5 + lift * 1.16, 0).lerp(goal, move)
    hero.position.addScaledVector(up, -fall * Hh * 0.95)
    tilt.set(lerp(-7, 3, smooth(0.4, 0.72, p)) * RAD, lerp(-27, 14, smooth(0.36, 0.76, p)) * RAD, lerp(5, 2, smooth(0.4, 0.7, p)) * RAD)
    q1.copy(camera.quaternion).multiply(q0.setFromEuler(tilt))
    hero.quaternion.identity().slerp(q1, ease(seg(p, 0.30, 0.49)))
    hero.updateMatrixWorld()
    hero.visible = p < 0.82
    h.uRot.value.setFromMatrix4(m4.makeRotationFromQuaternion(hero.quaternion))
    h.uFree.value = smooth(0.27, 0.42, p)
    h.uDim.value = 1 - 0.97 * smooth(0.65, 0.735, p)
    h.uScan.value = lerp(-0.86, 0.9, ease(seg(p, 0.41, 0.645)) * 0.6 + seg(p, 0.41, 0.645) * 0.4)
    h.uScanA.value = smooth(0.41, 0.44, p) * (1 - smooth(0.63, 0.7, p))
    h.uEmber.value = (1 - smooth(0.66, 0.75, p)) * (1 + 0.05 * Math.sin(time * 1.6))
    // the key window hangs where the card mirrors it at one chosen point, and that point drifts across the face
    dir.set(lerp(0.62, -0.42, smooth(0.36, 0.74, p)), 0.12, 0).applyMatrix4(hero.matrixWorld).sub(camera.position).normalize()
    dir.reflect(goal.set(0, 0, 1).applyQuaternion(hero.quaternion))
    h.uKeyA.value.set(dir.x, dir.y, dir.z, 9.6 * D * D) // as wide on the card at any distance
    dir.set(-0.42, 1, 0).normalize().applyQuaternion(hero.quaternion)
    h.uKeyB.value.set(dir.x, dir.y, dir.z, 0)

    // ---- lens and haze
    const f = lerp(dist, D, smooth(0.33, 0.47, p) * (1 - smooth(0.7, 0.82, p))), scale = lerp(1.5, 1, wide)
    u.uFocus.value.set(1 / f, lerp(1.7, 9, shown) * scale, 0, 0)
    const far = dist / 10.8
    u.uFog.value.set(look.fog[0] * Math.max(1, far), look.fog[1] * Math.max(1, far), 0, 0)
  }

  function render(rend, ctx, target) {
    post.render(rend, scene, camera, target ?? null, { time: ctx.reduced ? 0 : ctx.time, region, fade, back, paper: !dark, exposure: look.exposure, bloom: look.bloom, grain: look.grain })
  }

  // ---------------------------------------------------------------- warm up: compile against the real targets, then one full frame
  const idle = { p: 0.55, time: 0, pointer: { sx: 0, sy: 0 } }
  async function warm(rend) {
    await post.compile(rend, scene, camera)
    const before = rend.getRenderTarget(), tiny = new THREE.WebGLRenderTarget(16, 16)
    const all = [...scene.children], shown = all.map((o) => o.visible)
    for (const o of all) {
      for (const x of all) x.visible = x === o
      rend.setRenderTarget(post.hdr)
      rend.render(scene, camera)
      rend.setRenderTarget(before)
      await pause()
    }
    all.forEach((o, i) => { o.visible = shown[i] })
    render(rend, idle, tiny)
    rend.setRenderTarget(before)
    tiny.dispose()
  }
  setTheme(theme)
  resize(size?.w > 1 ? size.w : 1440, size?.h > 1 ? size.h : 900)
  update(idle)
  const warmed = warm(renderer)
  await warmed

  return {
    scene, camera, animated: true, update, resize, render, setTheme,
    warm: () => warmed,
    dispose() {
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
      post.dispose()
    },
  }
}
