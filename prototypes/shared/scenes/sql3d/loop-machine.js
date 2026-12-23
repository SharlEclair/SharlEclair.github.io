/**
 * ?sql=loop-machine  "The Loop" as a precision instrument: four machined decks (ASK, SAFETY CHECK, RUN, ANSWER) on slim posts.
 * A steel bead with a warm light in it rolls down a twin wire coil. An iris gauges it at SAFETY CHECK; at RUN a pawl catches it and the lamp
 * turns ember red. A gate swings, the bead takes the brass loop beside the stack, is read by a ring and re-formed by a jaw, passes the iris
 * again, the pawl lifts, the lamp turns green, the decks settle into line and the bead comes to rest in the ANSWER seat.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time and the pointer.
 * Route: loop-machine-path.js. Geometry: loop-machine-parts.js. Metal and light: loop-machine-look.js. Output: loop-machine-post.js.
 */
import { Y, TH, R, DECK_Z, BEAD, T, beadAt } from './loop-machine-path.js'
import { makeParts, drawAtlas, GEARS, POSTS, GAUGE, LAMP, PAWL, FLOOR } from './loop-machine-parts.js'
import { makeStudio, makeMetal, gemMaterial, floorMaterial } from './loop-machine-look.js'
import { createPost } from './loop-machine-post.js'
import { glowMaterial } from './tumbler3d-look.js'

const RAD = Math.PI / 180, TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10) }
const bump = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p))
const pause = () => new Promise((r) => setTimeout(r))

// Camera keys: p, target x y z, azimuth, elevation (degrees), frame height at the target, screen anchor x y
const WIDE = [
  [0.0, 0.0, 4.45, 0, 30, 24, 5.4, 0.655, 0.45],
  [0.17, 0.0, 3.4, 0, 28, 23, 4.9, 0.672, 0.49],
  [0.33, 0.1, 1.85, 0, 25, 23, 4.7, 0.68, 0.49],
  [0.48, 1.5, 2.5, 0, 16, 19, 5.05, 0.745, 0.49],
  [0.62, 0.7, 2.65, 0, 19, 21, 5.6, 0.7, 0.49],
  [0.8, 0.4, 1.35, 0, 25, 21, 6.4, 0.695, 0.5],
  [1.0, 0.6, 2.25, 0, 29, 20, 8.8, 0.695, 0.5],
]
const TALL = [
  [0.0, 0.35, 4.0, 0, 30, 24, 12.4, 0.5, 0.33],
  [0.17, 0.35, 3.4, 0, 28, 22, 12.2, 0.5, 0.34],
  [0.33, 0.45, 2.3, 0, 25, 21, 12.2, 0.5, 0.35],
  [0.47, 0.75, 2.4, 0, 17, 19, 12.4, 0.5, 0.35],
  [0.62, 0.7, 2.5, 0, 19, 20, 12.8, 0.5, 0.35],
  [0.8, 0.6, 2.1, 0, 25, 21, 13.4, 0.5, 0.35],
  [1.0, 0.6, 2.2, 0, 29, 20, 14, 0.5, 0.355],
]
/** Cubic Hermite through the keys, so the camera never stops at one. Flat at both ends. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h), t2 = t * t, t3 = t2 * t
  const last = keys.length - 1
  for (let c = 1; c < a.length; c += 1) {
    const sa = i === 0 ? 0 : (b[c] - keys[i - 1][c]) / (b[0] - keys[i - 1][0]), sb = i + 1 === last ? 0 : (keys[i + 2][c] - a[c]) / (keys[i + 2][0] - a[0])
    out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * sa + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * sb
  }
}

const OFF = [8, -4, 5, -7].map((v) => v * RAD) // the decks sit a little out of line until the answer lands
const PASS = [[0.03, 0.12], [0.14, 0.22], [0.26, 0.33], [0.78, 0.9]] // when each deck's train turns
const LEAVES = 9, KEY = [1.1, 1.04, 0.95]
const WARM = [1.0, 0.6, 0.26], EMBER = [1.0, 0.075, 0.016], GREEN = [0.05, 0.85, 0.27], PALE = [1, 0.8, 0.55]

export async function createScene({ THREE, renderer, size, theme }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 2, 90), own = []
  const keep = (x) => { own.push(x); return x }
  const atlas = keep(await drawAtlas(THREE, renderer))
  await pause()
  const look = makeMetal(THREE, atlas), u = look.u, parts = makeParts(THREE)
  const metal = keep(look.metal), beadMetal = keep(look.beadMetal)
  const mesh = (g, m, parent = scene) => { const o = new THREE.Mesh(keep(g), m); o.frustumCulled = false; parent.add(o); return o }
  const many = (g, n) => { const o = new THREE.InstancedMesh(keep(g), metal, n); o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(keep(o)); return o }

  // ---------------------------------------------------------------- instrument
  const decks = []
  for (let i = 0; i < 4; i += 1) { const d = new THREE.Group(); d.position.y = Y[i]; scene.add(d); mesh(await parts.deck(i), metal, d); decks.push(d) }
  const trains = [30, 20, 14].map((n) => ({ list: GEARS.filter((g) => g[3] === n), inst: null, n }))
  for (const t of trains) { t.inst = many(parts.gear(t.n), t.list.length); await pause() }
  const posts = many(parts.post(), POSTS.length * 3)
  const leaves = many(parts.blade(), LEAVES)
  mesh(await parts.coils(), metal)
  mesh(await parts.detour(), metal)
  mesh(await parts.stand(), metal)
  const gate = mesh(parts.gate(), metal)
  const pawl = mesh(parts.pawl(), metal, decks[2])
  pawl.position.set(PAWL[0], 0, PAWL[1])
  const needle = mesh(parts.needle(), metal, decks[1])
  needle.position.set(GAUGE[0], 0, GAUGE[1])
  const jaws = many(parts.jaw(), 2)
  const bead = mesh(parts.bead(), beadMetal)
  await pause()
  const gem = (g, parent) => mesh(g, keep(gemMaterial(THREE)), parent)
  const lamp = gem(parts.lamp(), decks[2]), seat = gem(parts.seatRing(), decks[3]), reader = gem(parts.diagRing(), scene)
  seat.material.uniforms.uGloss.value = reader.material.uniforms.uGloss.value = 0.1
  const floor = mesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2).translate(0, FLOOR, 0), keep(floorMaterial(THREE, u)))
  floor.renderOrder = -1
  const halo = () => { const o = mesh(new THREE.PlaneGeometry(1, 1), keep(glowMaterial(THREE, 'float d = length(vUv - 0.5) * 2.0; a = pow(max(0.0, 1.0 - d), 3.0);'))); o.renderOrder = 5; return o }
  const beadHalo = halo(), lampHalo = halo()
  beadHalo.material.depthTest = lampHalo.material.depthTest = false // a billboard would be cut by the deck it stands on

  // ---------------------------------------------------------------- theme
  const studios = {}, ink = new THREE.Color('#08080a'), paper = new THREE.Color('#e8e6db'), post = keep(createPost(THREE))
  let dark = true
  function setTheme(next) {
    dark = next !== 'light'
    const name = dark ? 'dark' : 'light'
    scene.environment = studios[name] ??= keep(makeStudio(THREE, name))
    scene.background = dark ? ink : null
    look.setTheme(name)
    fit()
    u.uKeyC.value.setRGB(...(dark ? KEY : [1.5, 1.48, 1.42]))
    u.uRimC.value.setRGB(...(dark ? [3.2, 1.75, 0.8] : [0.6, 0.58, 0.54]))
    u.uTextC.value.setRGB(...(dark ? [0.62, 0.6, 0.56] : [0.03, 0.03, 0.032]))
    u.uLine.value = dark ? 0.3 : 1
    u.uPool.value = dark ? 0.5 : 0.7
    u.uShade.value = dark ? 0.08 : 0.3 // paper bounces light back in under the decks
    floor.material.uniforms.uDark.value = dark ? 1 : 0
    floor.material.uniforms.uInk.value.copy(ink)
  }

  // ---------------------------------------------------------------- frame
  let aspect = 1
  const region = [0, 0, 1, 1] // left, top, right, bottom of the part that is rendered; on paper the shadow reaches further left
  function fit() { region[0] = aspect > 1.3 ? (dark ? 0.38 : 0.3) : 0; region[3] = aspect < 0.8 ? 0.7 : 1 }
  function resize(w, h) {
    aspect = w / h
    fit()
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
  const wide = [], tall = [], cam = [], look3 = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  function aim(p, sx, sy) {
    track(WIDE, p, wide)
    track(TALL, p, tall)
    const k = smooth(0.75, 1.45, aspect)
    for (let c = 1; c < wide.length; c += 1) cam[c] = lerp(tall[c], wide[c], k)
    const a = (cam[4] + sx * 1.8) * RAD, e = (cam[5] - sy * 1.2) * RAD, H = cam[6]
    dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    look3.set(cam[1], cam[2], cam[3])
    camera.position.copy(look3).addScaledVector(dir, H / (2 * Math.tan((camera.fov * RAD) / 2)))
    camera.lookAt(look3)
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    camera.position.addScaledVector(right, -(cam[7] - 0.5) * H * aspect).addScaledVector(up, (cam[8] - 0.5) * H)
    camera.updateMatrixWorld()
  }

  const M = new THREE.Matrix4(), N = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
  const at = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }
  const mix3 = (c, a, b, t, k) => c.setRGB(lerp(a[0], b[0], t) * k, lerp(a[1], b[1], t) * k, lerp(a[2], b[2], t) * k)
  const pawlRest = Math.atan2(PAWL[1], -PAWL[0])
  const spot = (out, i, x, y, z) => out.set(x, y, z).applyAxisAngle(UP, decks[i].rotation.y).add(decks[i].position)

  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 0 : ctx.time
    const breathe = 1 + 0.05 * Math.sin(time * 1.6)

    // decks, and the posts that lean until they line up
    const settle = ease(0.72, 0.92, p)
    for (let i = 0; i < 4; i += 1) {
      const d = decks[i]
      d.rotation.y = OFF[i] * (1 - settle)
      d.updateMatrixWorld()
      u.uDeck.value[i].set(DECK_Z * Math.sin(d.rotation.y), Y[i], DECK_Z * Math.cos(d.rotation.y), 0)
    }
    for (let i = 0; i < 3; i += 1) for (let k = 0; k < POSTS.length; k += 1) {
      const at0 = POSTS[k]
      spot(A, i + 1, at0[0], 0, at0[1])
      spot(B, i, at0[0], -TH, at0[1]).sub(A)
      const l = B.length()
      posts.setMatrixAt(i * POSTS.length + k, M.compose(A, Q.setFromUnitVectors(UP, B.divideScalar(l)), S.set(1, l, 1)))
    }
    posts.instanceMatrix.needsUpdate = true

    // gear trains
    for (const t of trains) {
      for (let k = 0; k < t.list.length; k += 1) {
        const g = t.list[k], d = g[0], again = d === 1 ? ease(0.6, 0.68, p) : d === 2 ? ease(0.64, 0.72, p) : 0
        M.makeRotationY(g[5] + g[4] * (ease(PASS[d][0], PASS[d][1], p) + again)).setPosition(g[1], 0, g[2])
        t.inst.setMatrixAt(k, N.multiplyMatrices(decks[d].matrixWorld, M))
      }
      t.inst.instanceMatrix.needsUpdate = true
    }

    // iris: opening radius, from the bead's own size to the full aperture
    const grip = Math.max(bump(p, 0.125, T.gauge + 0.005, 0.172, T.go + 0.006), bump(p, 0.585, 0.612, 0.622, 0.645))
    const open = lerp(lerp(0.3, 0.43, bump(p, T.gauge, T.go + 0.01, 0.24, 0.3) + bump(p, 0.61, 0.645, 0.7, 0.78)), BEAD + 0.012, grip)
    const swing = 2 * Math.asin(clamp((0.475 - open) / 1.12))
    for (let k = 0; k < LEAVES; k += 1) {
      const a = (k / LEAVES) * TAU
      M.makeRotationY(a + swing).setPosition(0.56 * Math.cos(a), 0.026 + k * 0.0045, -0.56 * Math.sin(a))
      leaves.setMatrixAt(k, N.multiplyMatrices(decks[1].matrixWorld, M))
    }
    leaves.instanceMatrix.needsUpdate = true
    needle.rotation.y = (215 - 124 * grip - 30 * bump(p, 0.1, 0.13, 0.66, 0.72)) * RAD

    // RUN: the fork, the gate, the lamp
    pawl.rotation.y = pawlRest - 38 * RAD * (1 - bump(p, 0.272, 0.3, 0.632, 0.668))
    gate.rotation.y = 74 * RAD * (1 - bump(p, 0.315, 0.355, 0.62, 0.66))
    const red = smooth(0.298, 0.32, p) * (1 - smooth(0.635, 0.665, p)), green = smooth(0.672, 0.7, p)
    const lampC = lamp.material.uniforms.uColor.value
    const redNow = red * (1 - 0.35 * smooth(0.37, 0.46, p)), greenNow = green * (1 - 0.25 * smooth(0.78, 0.95, p))
    lampC.setRGB(0.05 + EMBER[0] * redNow * 1.7 + GREEN[0] * greenNow * 1.7, 0.018 + EMBER[1] * redNow * 1.7 + GREEN[1] * greenNow * 1.7, 0.012 + EMBER[2] * redNow * 1.7 + GREEN[2] * greenNow * 1.7)
    spot(u.uLampP.value, 2, LAMP[0], 0.24, LAMP[1])
    u.uLampC.value.setRGB(EMBER[0] * redNow * 0.42 + GREEN[0] * greenNow * 0.3, EMBER[1] * redNow * 0.42 + GREEN[1] * greenNow * 0.3, EMBER[2] * redNow * 0.42 + GREEN[2] * greenNow * 0.3)

    // bead: out of round until the jaw has closed on it
    beadAt(p, at)
    bead.position.copy(at.pos)
    if (p > T.fail && p < 0.345) bead.position.y += 0.012 * Math.sin((p - T.fail) * 420) * (1 - smooth(T.fail, 0.345, p)) // it knocks against the fork
    bead.quaternion.copy(at.quat)
    const formed = smooth(0.532, 0.55, p)
    bead.scale.set(lerp(1.03, 1, formed), lerp(0.9, 1, formed), lerp(1.03, 1, formed))
    const hurt = bump(p, 0.3, 0.32, 0.53, 0.556), rest = smooth(0.84, 0.94, p)
    mix3(u.uBeadC.value, WARM, EMBER, hurt * 0.75, (0.3 + 0.3 * rest) * breathe)
    mix3(u.uSelf.value, WARM, EMBER, hurt * 0.75, 3.6 * breathe)
    u.uBeadP.value.copy(bead.position)

    // stations
    const read = bump(p, 0.405, 0.435, 0.455, 0.49), bite = bump(p, 0.522, 0.54, 0.552, 0.575)
    mix3(reader.material.uniforms.uColor.value, WARM, WARM, 0, 0.05 + 3.2 * read)
    for (let s = 0; s < 2; s += 1) {
      M.makeRotationY(s * Math.PI).premultiply(N.makeTranslation((s ? -1 : 1) * 0.17 * (1 - bite), 0, 0)).premultiply(parts.at.fix)
      jaws.setMatrixAt(s, M)
    }
    jaws.instanceMatrix.needsUpdate = true
    mix3(seat.material.uniforms.uColor.value, WARM, PALE, 0.6, 0.03 + 3 * smooth(0.82, 0.96, p) * breathe)

    // focus: light falls away from the bead, and opens to the whole instrument at the end
    const wideOpen = smooth(0.78, 0.97, p)
    u.uFocus.value.set(bead.position.x * 0.6, bead.position.y, bead.position.z, (dark ? 0.86 : 0) * (1 - wideOpen))
    floor.material.uniforms.uAmp.value = 0.35 + 0.65 * wideOpen
    if (dark) u.uKeyC.value.setRGB(KEY[0], KEY[1], KEY[2]).multiplyScalar(1 + 0.7 * wideOpen)
    scene.environmentIntensity = dark ? 1 + 0.35 * wideOpen : 1

    aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
    scene.environmentRotation.y = lerp(-8, 8, p) * RAD
    const glow = dark ? 1 : 0.35
    dir.subVectors(camera.position, bead.position).normalize()
    beadHalo.position.copy(bead.position).addScaledVector(dir, BEAD * 1.3)
    beadHalo.quaternion.copy(camera.quaternion)
    beadHalo.scale.setScalar(1.25)
    mix3(beadHalo.material.uniforms.uColor.value, WARM, EMBER, hurt * 0.75, 1)
    let clear = 1 // but it must not shine through a deck that hides the bead
    for (let i = 0; i < 4; i += 1) {
      const t = (Y[i] - TH - bead.position.y) / dir.y, c = u.uDeck.value[i]
      if (t > -0.3) clear *= smooth(R - 0.12, R + 0.05, Math.hypot(bead.position.x + dir.x * Math.max(0, t) - c.x, bead.position.z + dir.z * Math.max(0, t) - c.z)) + (t < 0 ? smooth(0, -0.25, t) : 0)
    }
    beadHalo.material.uniforms.uAmp.value = 0.07 * glow * breathe * clamp(clear)
    lampHalo.position.copy(u.uLampP.value).addScaledVector(dir, 0.12)
    lampHalo.quaternion.copy(camera.quaternion)
    lampHalo.scale.setScalar(1.7)
    lampHalo.material.uniforms.uColor.value.copy(u.uLampC.value)
    lampHalo.material.uniforms.uAmp.value = 0.8 * glow
    // each name wakes as the bead reaches its deck
    const on = dark ? 0.42 : 0.72
    u.uText.value.set(
      on + (1 - on) * (1 - smooth(0.1, 0.16, p)), on + (1 - on) * Math.max(bump(p, 0.11, 0.15, 0.22, 0.28), bump(p, 0.56, 0.6, 0.64, 0.68)),
      on + (1 - on) * Math.max(bump(p, 0.25, 0.3, 0.37, 0.43), bump(p, 0.64, 0.67, 0.71, 0.76)), on + (1 - on) * smooth(0.78, 0.88, p))
    if (dark) u.uText.value.lerp(S4, 0.7 * wideOpen)
  }
  const S4 = new THREE.Vector4(0.85, 0.85, 0.85, 1)

  function render(rend, ctx, target) {
    const time = ctx.reduced ? 0 : ctx.time
    if (dark) post.render(rend, scene, camera, target ?? null, region, ink, null, time, 1.0, aspect < 0.8 ? 0.22 : 0.28, 0.05)
    else post.render(rend, scene, camera, target ?? null, region, ink, paper, time, 0.95, 0, 0.02)
  }

  // ---------------------------------------------------------------- warm up inside createScene: compile without blocking, then one upload per task
  setTheme(theme)
  resize(size.w, size.h)
  update({ p: 0.5, time: 0, pointer: { sx: 0, sy: 0 } })
  await post.compile(renderer, scene, camera)
  await pause()
  const probe = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), drawn = []
  scene.traverse((o) => { if (o.isMesh) { drawn.push(o); o.visible = false } })
  for (const o of drawn) {
    o.visible = true
    renderer.setRenderTarget(probe)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    o.visible = false
    await pause()
  }
  for (const o of drawn) o.visible = true
  probe.dispose()

  return {
    scene, camera, animated: true, update, resize, render, setTheme,
    async warm() {}, // everything was compiled for the real targets above
    dispose() { for (const o of own) o.dispose() },
  }
}
