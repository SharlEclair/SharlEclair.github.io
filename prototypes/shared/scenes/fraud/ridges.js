/**
 * ?fraud=ridges  "Ridges": a fingerprint as a landscape.
 * A low flight over moonlit ridges, small lights running along the crests. One slows where the lines do not join, circles it in amber
 * and rakes it with a narrow beam; the fault is marked in ember, the ground settles, and the camera rises until the land is one print.
 * It stands for a fast check that lets most payments pass and a careful one that stops at the few that do not fit.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time (slow drift) and the pointer.
 * Relief: ridges-field.js. Ridge lines: ridges-paths.js. Materials: ridges-look.js. Output: harvest/orbit-post-cine.js.
 */
import { createCinePost } from '../harvest/orbit-post-cine.js'
import { bakeRelief, makeGrain, swell, SEAM } from './ridges-field.js'
import { makeLook, COUNT } from './ridges-look.js'
import { LANES, HERO, LEAVE } from './ridges-paths.js'

const RAD = Math.PI / 180, TAU = Math.PI * 2, STEP = 0.16
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const seg = (p, a, b) => clamp((p - a) / (b - a))
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const smooth = (a, b, p) => { const t = seg(p, a, b); return t * t * (3 - 2 * t) }
const pause = () => new Promise((r) => setTimeout(r))

// Camera keys: p, target x and print y, azimuth, elevation (degrees), log2 of the frame height at the target, screen anchor x y
const L2 = Math.log2
const WIDE = [
  [0.0, -10.6, -3.0, -8, 13, L2(5.4), 0.68, 0.60],
  [0.26, -0.6, 1.0, -11, 25, L2(12.5), 0.69, 0.50],
  [0.5, 7.9, -5.6, -18, 33, L2(14), 0.70, 0.54],
  [0.66, 7.7, -5.0, -17, 40, L2(16.5), 0.70, 0.52],
  [1.0, 0, -0.4, -6, 51, L2(57), 0.70, 0.455],
]
const TALL = [
  [0.0, -10.6, -3.0, -8, 14, L2(9), 0.5, 0.38],
  [0.26, -0.6, 1.0, -11, 27, L2(20), 0.5, 0.33],
  [0.5, 7.9, -5.6, -18, 35, L2(24), 0.5, 0.31],
  [0.66, 7.7, -5.0, -17, 42, L2(27), 0.5, 0.30],
  [1.0, 0, -0.4, -6, 58, L2(100), 0.5, 0.29],
]
/** Cubic Hermite through the keys, flat at both ends. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h), t2 = t * t, t3 = t2 * t
  const slope = (k, c) => (k === 0 || k === keys.length - 1 ? 0 : (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0]))
  for (let c = 1; c < a.length; c += 1) out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1, c)
  return out
}
/** Three points for one, on a Catmull-Rom curve. */
function fine(P) {
  const n = P.length / 2, out = [], at = (i, c) => P[clamp(i, 0, n - 1) * 2 + c]
  for (let i = 0; i < n - 1; i += 1) for (let k = 0; k < 3; k += 1) for (let c = 0; c < 2; c += 1) {
    const t = k / 3, a = at(i - 1, c), b = at(i, c), d = at(i + 1, c), e = at(i + 2, c)
    out.push(b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a))))
  }
  return out
}
/** Point at arc length s on a stored ridge line, into out[0], out[1] (print space). */
function along(P, s, out) {
  const n = P.length / 2 - 1, u = clamp(s / STEP, 0, n - 1e-4), i = Math.floor(u), k = u - i
  out[0] = lerp(P[i * 2], P[i * 2 + 2], k) / 50
  out[1] = lerp(P[i * 2 + 1], P[i * 2 + 3], k) / 50
  return out
}

/** Ground grid, denser where the camera flies low; only the cells under the print. */
async function groundTiles(THREE) {
  const axis = (lo, hi, base, peak, at, w, at2) => { // second bump: the fault
    const v = [lo]
    while (v[v.length - 1] < hi) { const x = v[v.length - 1], d = (x - at) / w, e = (x - at2) / 3; v.push(x + 1 / (base + peak / (1 + d * d) + 6 * Math.exp(-e * e))) }
    return v
  }
  const xs = axis(-25, 25, 6, 9, -9.5, 5, SEAM.x), ys = axis(-31.5, 31.5, 6, 7, 1, 10, SEAM.y), nx = xs.length, ny = ys.length
  const pos = new Float32Array(nx * ny * 3)
  for (let j = 0, o = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) { pos[o++] = xs[i]; pos[o++] = 0; pos[o++] = -ys[j] }
  const position = new THREE.BufferAttribute(pos, 3), tiles = [], N = 96
  // tiles share the vertices; each has three index sets (every, every 2nd, every 4th line) and laps one step over its neighbours
  for (let j0 = 0; j0 < ny - 1; j0 += N) for (let i0 = 0; i0 < nx - 1; i0 += N) {
    const lods = []
    let k = 0
    for (const st of [1, 2, 4]) {
      const idx = new Uint32Array(((N / st + 1) ** 2) * 6), ci = (i) => Math.min(i, nx - 1), cj = (j) => Math.min(j, ny - 1)
      k = 0
      const iN = Math.min(i0 + N + st, nx - 1), W = 12 * st // narrow columns, so the GPU reuses the vertices of the row before
      for (let c0 = i0; c0 < iN; c0 += W) for (let j = j0; j < Math.min(j0 + N + st, ny - 1); j += st) for (let i = c0; i < Math.min(c0 + W, iN); i += st) {
        if ((xs[i] / 25.6) ** 2 + (ys[j] / 32.1) ** 2 > 1) continue
        const i2 = ci(i + st), j2 = cj(j + st) * nx, a = j * nx + i, b = j * nx + i2, c = j2 + i, d = j2 + i2
        idx[k] = a; idx[k + 1] = b; idx[k + 2] = c; idx[k + 3] = b; idx[k + 4] = d; idx[k + 5] = c; k += 6
      }
      if (!k) break
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', position)
      g.setIndex(new THREE.BufferAttribute(idx.slice(0, k), 1))
      const x0 = xs[i0], x1 = xs[ci(i0 + N)], y0 = ys[j0], y1 = ys[cj(j0 + N)]
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, 1.5, -(y0 + y1) / 2), Math.hypot(x1 - x0, y1 - y0) / 2 + 2)
      lods.push(g)
    }
    if (lods.length === 3) tiles.push(lods)
    await pause()
  }
  return tiles
}

export async function createScene({ THREE, renderer, size, theme }) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 260)
  const own = []
  const keep = (x) => { own.push(x); return x }
  const relief = await bakeRelief(THREE, renderer)
  keep(relief.main); keep(relief.patch)
  await pause()
  const look = makeLook(THREE, relief, keep(await makeGrain(THREE)))
  await pause()
  const add = (o) => { o.frustumCulled = false; keep(o.geometry); keep(o.material); scene.add(o); return o }
  keep(look.ground)
  const tiles = (await groundTiles(THREE)).map((lods) => { const o = new THREE.Mesh(lods[0], look.ground); lods.forEach(keep); o.userData.lods = lods; scene.add(o); return o })
  await pause()

  // ---------------------------------------------------------------- running lights: one or two on every ridge line
  const runs = []
  LANES.map(fine).forEach((P, i) => {
    const len = (P.length / 2 - 1) * STEP, span = len + 14, n = len > 40 ? 2 : 1, dir = 1
    // lines near the opening view already carry their light through it
    let near = 99, s0 = 0
    for (let j = 0; j < P.length / 2; j += 1) { const d = Math.hypot(P[j * 2] / 50 + 10, P[j * 2 + 1] / 50 - 1.5); if (d < near) { near = d; s0 = j * STEP } }
    const at = near < 7 ? s0 + (((i * 2) % 3) - 1.2) * 2.6 + 2 * span : ((i * 0.618 + 0.21) % 1) * span
    for (let k = 0; k < n && runs.length < COUNT; k += 1) runs.push({ P, len, span, at: at + (k * span) / n, speed: dir * (0.8 + 0.4 * ((i * 0.37) % 1)), amp: 0.7 + 0.3 * ((i * 0.71) % 1) })
  })
  const rp = [], rd = [], rr = [], ri = []
  for (const r of runs) {
    const n = r.P.length / 2, o = rp.length / 3
    for (let i = 0; i < n; i += 1) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = r.P[b * 2] - r.P[a * 2], dy = r.P[b * 2 + 1] - r.P[a * 2 + 1], l = Math.hypot(dx, dy) || 1
      for (const s of [-1, 1]) { rp.push(r.P[i * 2] / 50, 0, -r.P[i * 2 + 1] / 50); rd.push(dy / l, dx / l, s, i * STEP); rr.push(r.at, r.speed, r.len, r.amp) }
      if (i < n - 1) { const q = o + i * 2; ri.push(q, q + 1, q + 2, q + 1, q + 3, q + 2) }
    }
  }
  const rg = new THREE.BufferGeometry()
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3))
  rg.setAttribute('aDir', new THREE.Float32BufferAttribute(rd, 4))
  rg.setAttribute('aRun', new THREE.Float32BufferAttribute(rr, 4))
  rg.setIndex(ri)
  add(new THREE.Mesh(rg, look.trail)).renderOrder = 1
  const sg = new THREE.BufferGeometry(), N = COUNT + 1
  const sPos = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const sCol = new THREE.BufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage)
  sg.setAttribute('position', sPos)
  sg.setAttribute('aCol', sCol)
  add(new THREE.Points(sg, look.spark)).renderOrder = 3
  const bg = new THREE.BufferGeometry()
  bg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3))
  bg.setIndex([0, 1, 2, 1, 3, 2])
  const beam = add(new THREE.Mesh(bg, look.beam))
  beam.renderOrder = 2

  // ---------------------------------------------------------------- theme
  const post = keep(createCinePost(THREE))
  const paper = new THREE.Color('#e8e6db'), ink = new THREE.Color()
  const U = look.ground.uniforms, S = look.shared
  ink.setRGB(S.uBack.value.x, S.uBack.value.y, S.uBack.value.z, THREE.LinearSRGBColorSpace)
  let dark = true
  function setTheme(next) {
    dark = next !== 'light'
    S.uDark.value = dark ? 1 : 0
    scene.background = dark ? ink : null
  }

  // ---------------------------------------------------------------- frame
  let aspect = 1
  function resize(w, h, dpr = 1) {
    aspect = w / h
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    const k = smooth(0.75, 1.45, aspect)
    S.uQuiet.value.set(lerp(-1, 0.24, k), lerp(-0.5, 0.68, k), lerp(0.30, -1, k), lerp(0.48, -0.5, k))
    S.uPx.value = (2 * Math.tan((camera.fov * RAD) / 2)) / (h * dpr)
  }
  const wide = [], tall = [], cam = [], T = new THREE.Vector3(), a2 = [0, 0], b2 = [0, 0]
  function aim(p, sx, sy) {
    track(WIDE, p, wide)
    track(TALL, p, tall)
    const k = smooth(0.75, 1.45, aspect)
    for (let c = 1; c < wide.length; c += 1) cam[c] = lerp(tall[c], wide[c], k)
    const [, x, y, az, el, lh, ax, ay] = cam, a = (az + sx * 1.5) * RAD, e = (el - sy * 1.0) * RAD
    const dist = 2 ** lh / (2 * Math.tan((camera.fov * RAD) / 2))
    const g = swell(x, y)
    T.set(x, g, -y)
    camera.position.set(x + Math.sin(a) * Math.cos(e) * dist, Math.sin(e) * dist + g, -y + Math.cos(a) * Math.cos(e) * dist)
    camera.lookAt(T)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] = -(2 * ax - 1)
    camera.projectionMatrix.elements[9] = -(1 - 2 * ay)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    const far = smooth(0.28, 0.8, p)
    U.uFar.value.set(dist + lerp(0, 50, far), dist + lerp(20, 130, far))
    for (const o of tiles) { // coarser tiles once a ridge is only a few pixels wide
      const b = o.userData.lods[0].boundingSphere, px = 1 / (Math.max(1, camera.position.distanceTo(b.center) - b.radius * 0.7) * S.uPx.value)
      o.geometry = o.userData.lods[px > 68 ? 0 : px > 30 ? 1 : 2]
    }
  }

  const HERO2 = fine(HERO), LEAVE2 = fine(LEAVE)
  const heroLen = (HERO2.length / 2 - 1) * STEP
  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 8 : ctx.time
    aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
    S.uTime.value = time
    S.uLoose.value = 1 - ease(seg(p, 0.68, 0.86))
    const flow = 40 * p + time * 0.55
    S.uFlow.value = flow

    let lit = 0
    const reach = 2 ** cam[5] * 1.1
    runs.forEach((r, i) => {
      const s = (r.at + r.speed * flow) % r.span
      along(r.P, s, a2)
      const on = smooth(0, 4, s) * (1 - smooth(r.len - 4, r.len, s)) * r.amp
      sPos.setXYZ(i, a2[0], 0.05, -a2[1])
      dark ? sCol.setXYZW(i, 0.62, 0.80, 1, on) : sCol.setXYZW(i, 0.03, 0.035, 0.05, on)
      if (on > 0.01 && Math.hypot(a2[0] - cam[1], a2[1] - cam[2]) < reach) U.uL.value[lit++].set(a2[0], 0.58 + swell(a2[0], a2[1]), -a2[1], on)
    })

    U.uCount.value = lit

    // the one that stops: runs in, slows, circles once, rakes, then rejoins the traffic
    const warm = smooth(0.24, 0.42, p) * (1 - smooth(0.80, 0.95, p))
    along(HERO2, heroLen - 27 * (1 - ease(seg(p, -0.22, 0.44))) - 0.3, a2)
    const go = seg(p, 0.34, 0.60), th = lerp(-0.75, 0.0, ease(go)) * TAU - Math.PI * 0.0, orbit = smooth(0.30, 0.43, p)
    const eu = 4.9 * Math.cos(th), ev = 3.0 * Math.sin(th)
    b2[0] = SEAM.x + SEAM.ty * eu + SEAM.tx * ev
    b2[1] = SEAM.y - SEAM.tx * eu + SEAM.ty * ev
    let hx = lerp(a2[0], b2[0], orbit), hy = lerp(a2[1], b2[1], orbit), hz = lerp(0.05, 0.75, orbit)
    const out = smooth(0.72, 0.84, p)
    along(LEAVE2, 16 * ease(seg(p, 0.70, 1.15)), a2)
    hx = lerp(hx, a2[0], out); hy = lerp(hy, a2[1], out); hz = lerp(hz, 0.05, out)
    const amp = lerp(0.8, 1.5, warm)
    sPos.setXYZ(COUNT, hx, hz, -hy)
    dark ? sCol.setXYZW(COUNT, lerp(0.62, 1, warm), lerp(0.80, 0.50, warm), lerp(1, 0.13, warm), amp)
      : sCol.setXYZW(COUNT, lerp(0.03, 0.72, warm), lerp(0.035, 0.27, warm), lerp(0.05, 0.02, warm), 1)
    sPos.needsUpdate = sCol.needsUpdate = true
    U.uHeroC.value.set(lerp(0.5, 1, warm), lerp(0.7, 0.44, warm), lerp(1, 0.10, warm))
    const hb = swell(hx, hy) + 0.3 + hz
    U.uHero.value.set(hx, hb + 0.25, -hy, lerp(3, 26, warm) * (1 - 0.35 * smooth(0.5, 0.6, p)))

    // the beam: from the outer end of the fault, swept once across it
    const rake = smooth(0.50, 0.57, p) * (1 - smooth(0.70, 0.77, p))
    const sweep = lerp(-0.42, 0.0, ease(seg(p, 0.50, 0.68))), sx = SEAM.x - hx, sy = SEAM.y - hy, l = Math.hypot(sx, sy) || 1
    const ca = Math.cos(sweep), sa = Math.sin(sweep), rx = (sx * ca - sy * sa) / l, ry = (sx * sa + sy * ca) / l
    U.uRay.value.set(rx, ry, smooth(0.56, 0.66, p), rake * 9)
    look.beam.uniforms.uA.value.set(hx, hb, -hy)
    look.beam.uniforms.uB.value.set(hx + rx * 7.6, swell(hx + rx * 7.6, hy + ry * 7.6) + 0.25, -(hy + ry * 7.6))
    look.beam.uniforms.uAmp.value = rake * (dark ? 0.32 : 0.35)
    beam.visible = rake > 0.002

    const marked = smooth(0.60, 0.70, p), breathe = 1 + 0.07 * Math.sin(time * 0.9)
    U.uMark.value.set(marked * breathe, lerp(4.2, -4.4, ease(seg(p, 0.60, 0.74))), lerp(0.05, 0.11, smooth(0.72, 1, p)), lerp(1.5, 0.85, smooth(0.75, 1, p)))
    // the moon lies on the near ridges first, dims while the light works, then falls across the whole print
    const wideOpen = smooth(0.68, 1, p)
    U.uMoon.value.set(lerp(lerp(-10, 6, smooth(0, 0.5, p)), -7, wideOpen), lerp(lerp(3, -4, smooth(0, 0.5, p)), 7, wideOpen), lerp(11, 21, wideOpen), 1 - 0.62 * smooth(0.34, 0.5, p) * (1 - smooth(0.68, 0.9, p)))
    U.uMist.value = dark ? lerp(2.1, 0.35, smooth(0.15, 0.8, p)) : 0.6
    look.trail.uniforms.uAmp.value = 1
  }

  function render(rend, ctx, target) {
    if (target) S.uRes.value.set(target.width, target.height)
    else rend.getDrawingBufferSize(S.uRes.value)
    const time = ctx.reduced ? 0 : ctx.time
    post.render(rend, scene, camera, target ?? null, dark
      ? { time, vig: 0, bloom: 0.4, thr: 0.9, grain: 0.045, exposure: 1.1 }
      : { time, vig: 0, paper, grain: 0.02, exposure: 1.0 })
  }
  const warm = (rend) => post.warm(rend, scene, camera)

  setTheme(theme)
  resize(size.w, size.h, size.dpr)
  update({ p: 0.6, time: 0, pointer: { sx: 0, sy: 0 } })
  await warm(renderer)
  await pause()
  // first draw of everything into a tiny target: uploads and the output passes, a few tiles at a time
  const probe = new THREE.WebGLRenderTarget(8, 8), drawn = scene.children.filter((o) => o.visible)
  for (const o of drawn) o.visible = false
  for (let i = 0; i < drawn.length; i += 8) {
    for (const o of drawn.slice(i, i + 8)) o.visible = true
    post.render(renderer, scene, camera, probe, {})
    renderer.setRenderTarget(null)
    for (const o of drawn) o.visible = false
    await pause()
  }
  for (const o of drawn) o.visible = true
  probe.dispose()

  return { scene, camera, animated: true, update, resize, render, setTheme, warm, dispose() { for (const o of own) o.dispose() } }
}
