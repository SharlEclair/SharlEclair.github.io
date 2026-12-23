/** Baked tiling textures for the switchyard. Both bake in slices so no single task runs long. */
/** Yield to the browser. A message, not a timer: timers are clamped to 4 ms, and to a second in a background tab. */
export const pause = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r() }; c.port2.postMessage(0) })
/** await breathe() inside a loop yields whenever the current slice has run long enough. */
export const breather = (t0 = performance.now()) => async () => { if (performance.now() - t0 > 12) { await pause(); t0 = performance.now() } }
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

function finish(THREE, data, n, aniso) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = aniso
  t.needsUpdate = true
  return t
}

/** Crushed stone, piled: every stone is a few cut planes and the highest one wins. rg = normal xz, b = cavity, a = tone of each stone. */
export async function bakeBallast(THREE, aniso) {
  const n = 512, w = n - 1, rand = rng(11)
  const H = new Float32Array(n * n), tone = new Float32Array(n * n)
  const breathe = breather()
  for (let k = 0; k < 3600; k += 1) {
    const r = 6.5 + 8.5 * rand() ** 1.8, x0 = Math.floor(rand() * n), y0 = Math.floor(rand() * n), lift = rand() * 10 + k * 0.001, tn = rand(), cut = []
    let a = rand() * 6.283
    for (let i = 0; i < 5; i += 1) { a += 0.9 + rand() * 0.7; const s = 1.1 + rand() * 1.5; cut.push(Math.cos(a) * s, Math.sin(a) * s, r * s * (0.72 + rand() * 0.28)) }
    const ta = rand() * 6.283, ts = 0.12 + rand() * 0.75, tx = Math.cos(ta) * ts, ty = Math.sin(ta) * ts, top = r * (0.6 + rand() * 0.45), m = Math.ceil(r * 1.35)
    for (let y = -m; y <= m; y += 1) for (let x = -m; x <= m; x += 1) {
      let h = top + x * tx + y * ty
      for (let i = 0; i < 15; i += 3) h = Math.min(h, cut[i + 2] - x * cut[i] - y * cut[i + 1])
      if (h <= 0) continue
      const j = ((y0 + y) & w) * n + ((x0 + x) & w)
      if (h + lift > H[j]) { H[j] = h + lift; tone[j] = tn }
    }
    await breathe()
  }
  // Cavity: height against a wide box average (two running-sum passes)
  const avg = new Float32Array(n * n), tmp = new Float32Array(n * n), rad = 9, span = rad * 2 + 1
  for (const [src, dst, sx, sy] of [[H, tmp, 1, n], [tmp, avg, n, 1]]) {
    for (let j = 0; j < n; j += 1) {
      let sum = 0
      for (let i = -rad; i <= rad; i += 1) sum += src[(i & w) * sx + j * sy]
      for (let i = 0; i < n; i += 1) { dst[i * sx + j * sy] = sum / span; sum += src[((i + rad + 1) & w) * sx + j * sy] - src[((i - rad) & w) * sx + j * sy] }
    }
    await breathe()
  }
  const out = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const i = y * n + x
      const nx = (H[y * n + ((x - 1) & w)] - H[y * n + ((x + 1) & w)]) * 0.55
      const ny = (H[((y - 1) & w) * n + x] - H[((y + 1) & w) * n + x]) * 0.55
      const l = 1 / Math.hypot(nx, ny, 1)
      out[i * 4] = 127.5 + 127.5 * nx * l
      out[i * 4 + 1] = 127.5 + 127.5 * ny * l
      out[i * 4 + 2] = 255 * Math.min(1, Math.max(0, 0.5 + (H[i] - avg[i]) * 0.055))
      out[i * 4 + 3] = 255 * tone[i]
    }
    await breathe()
  }
  return finish(THREE, out, n, aniso)
}

/** Tiling value noise: r = broad, g = medium, b = fine, a = streaks along x (wood grain, rust runs). */
export async function bakeNoise(THREE) {
  const n = 256, out = new Uint8Array(n * n * 4)
  const layer = (seed, fx, fy, oct) => {
    const rand = rng(seed), grids = []
    for (let o = 0; o < oct; o += 1) { const gx = fx << o, gy = fy << o; grids.push([gx, gy, Float32Array.from({ length: gx * gy }, rand)]) }
    return (x, y) => {
      let s = 0, a = 0.5, tot = 0
      for (const [gx, gy, g] of grids) {
        const u = (x / n) * gx, v = (y / n) * gy, i = Math.floor(u), j = Math.floor(v)
        let f = u - i, h = v - j
        f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h)
        const i1 = (i + 1) % gx, j0 = j * gx, j1 = ((j + 1) % gy) * gx
        s += a * ((g[j0 + i] * (1 - f) + g[j0 + i1] * f) * (1 - h) + (g[j1 + i] * (1 - f) + g[j1 + i1] * f) * h)
        tot += a; a *= 0.5
      }
      return s / tot
    }
  }
  const L = [layer(3, 4, 4, 4), layer(5, 12, 12, 3), layer(7, 48, 48, 2), layer(9, 3, 64, 2)]
  const breathe = breather()
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) for (let c = 0; c < 4; c += 1) out[(y * n + x) * 4 + c] = 255 * L[c](x, y)
    await breathe()
  }
  return finish(THREE, out, n, 1)
}
