/**
 * The yard, in metres. Down-track distance d runs along -z, x is to the right, y = 0 is the top of the sleepers.
 * Every track is a centreline x(d), so rails, sleepers and the ballast bed all come from the same functions.
 * Vertex layout of the merged solid mesh: position, normal, color (albedo), aM = (roughness, metalness, slide, track id).
 *   slide     how much a vertex follows the points (1 at the blade tip, 0 at the heel)
 *   track id  0 main, 1 new route, 2 left feeder, 3 right feeder (rail heads that carry light), 8 reflector, 9 nothing
 */
import { pause, breather } from './switchyard3d-tex.js'

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

export const GAUGE = 1.435
export const TOE = 12          // tip of the moving blades
export const BUFFER = 33
export const SIGNAL = { x: -2.02, d: 13.4, red: 2.72, green: 3.16 }
export const THROW = 0.17
export const HEAD_Y = 0.176
const HG = GAUGE / 2, R = 65, W = 0.074

/** Lateral offset of a turnout route after running D metres: arc, straight, arc back to parallel. */
const turnout = (reach, slope, exitR) => {
  const d1 = R * slope, x1 = (R * slope * slope) / 2, xe = (exitR * slope * slope) / 2, hold = (reach - x1 - xe) / slope, d2 = d1 + hold, d3 = d2 + exitR * slope
  return (D) => {
    if (D <= 0) return 0
    if (D < d1) return (D * D) / (2 * R)
    if (D < d2) return x1 + (D - d1) * slope
    if (D < d3) return reach - ((d3 - D) ** 2) / (2 * exitR)
    return reach
  }
}
const goodT = turnout(8.2, 0.21, 190), feedT = turnout(4.6, 0.2, R)
const LEFT_TOE = -8, RIGHT_TOE = 2
export const routeX = (d) => goodT(d - TOE)
const leftX = (d) => -feedT(LEFT_TOE - d)
const rightX = (d) => feedT(RIGHT_TOE - d)

// [centreline, first d, last d]
const TRACKS = [
  [() => 0, -44, BUFFER + 1.5], [routeX, TOE, 230], [leftX, -44, LEFT_TOE], [rightX, -36, RIGHT_TOE],
  [() => -4.6, -44, 230], [() => -9.4, -44, 230], [() => 14.2, 10, 230], [() => 19, 20, 230],
]

class Mesher {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = [] }
  get count() { return this.p.length / 3 }
  vert(x, y, z, nx, ny, nz, c, rough, metal, slide, trk) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.m.push(rough, metal, slide, trk)
  }
  add(geo, matrix, c, rough, metal, { slide = 0, trk = 9, flip = 1 } = {}) {
    const base = this.count, g = geo.applyMatrix4(matrix), P = g.attributes.position, N = g.attributes.normal
    for (let k = 0; k < P.count; k += 1) this.vert(P.getX(k), P.getY(k), P.getZ(k), N.getX(k) * flip, N.getY(k) * flip, N.getZ(k) * flip, c, rough, metal, slide, trk)
    for (let k = 0; k < (g.index ?? P).count; k += 1) { const j = flip < 0 ? k + [0, 1, -1][k % 3] : k; this.i.push(base + (g.index ? g.index.array[j] : j)) }
    g.dispose()
  }
  build(THREE) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 4))
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1))
    return g
  }
}

// Rail section around the head centre: [x, y, nx, ny] pairs, one quad per pair. Real 60 kg proportions: foot, thin web, head.
const FACES = [
  [[0.075, 0.006, 0.18, 0.98], [0.014, 0.034, 0.5, 0.86]], [[0.0095, 0.036, 1, 0.1], [0.0095, 0.132, 1, -0.1]],
  [[0.0095, 0.132, 0.35, -0.94], [0.037, 0.142, 0.35, -0.94]], [[0.037, 0.142, 1, 0], [0.037, 0.162, 0.97, 0.25]],
  [[0.037, 0.162, 0.8, 0.6], [0.025, 0.1735, 0.3, 0.954]],
]
const TOP = [[0.025, 0.1735, 0.3, 0.954], [-0.025, 0.1735, -0.3, 0.954]]
const PROFILE = [...FACES, TOP, ...FACES.map(([a, b]) => [[-b[0], b[1], -b[2], b[3]], [-a[0], a[1], -a[2], a[3]]])]
const FAR = PROFILE.filter((_, k) => ![0, 2, 8, 10].includes(k)) // web, head and crown are all that shows past the first tracks
const RUST = [0.052, 0.03, 0.02], STEEL = [0.56, 0.57, 0.58]

/**
 * One rail. side = -1 | 1 names which gauge face it carries. opt.taper(d) planes the head down to a blade, opt.shift(d) moves it
 * sideways, opt.slide(d) ties it to the points.
 */
function rail(M, X, side, d0, d1, step, trk, opt = {}) {
  if (d1 - d0 < 0.05) return
  const n = Math.max(1, Math.round((d1 - d0) / step)), prof = opt.far ? FAR : PROFILE, base = M.count
  for (let k = 0; k <= n; k += 1) {
    const d = d0 + ((d1 - d0) * k) / n, e = 0.05
    const s = (X(d + e) - X(d - e)) / (2 * e), l = Math.hypot(1, s)
    const wide = opt.taper ? opt.taper(d) : 1
    const cx = X(d) + side * (HG * l + (W / 2) * wide) + (opt.shift ? opt.shift(d) : 0)
    const drop = (1 - wide) * 0.008, sl = opt.slide ? opt.slide(d) : 0
    for (const quad of prof) for (const [px, py, nx, ny] of quad) {
      const head = py > 0.15
      M.vert(cx + px * wide, py - drop, -d, nx / l, ny, (nx * s) / l, head ? STEEL : RUST, head ? 0.2 : 0.62, head ? 1 : 0, sl, trk)
    }
  }
  const row = prof.length * 2
  for (let k = 0; k < n; k += 1) for (let q = 0; q < prof.length; q += 1) {
    const a = base + k * row + q * 2, b = a + row
    M.i.push(a, b, a + 1, b, b + 1, a + 1)
  }
}

/** Rails of a turnout: two blades, the frog gap where they cross, and the curved stock rail. dir = which way it opens. */
function points(M, X, toe, dir, hand, mainTo, branchTo, trkMain, trkBranch, slide) {
  const off = (d) => Math.abs(X(d)), at = (o) => toe + dir * Math.sqrt(2 * R * o)
  const span = (a, b) => (a < b ? [a, b] : [b, a])
  const taper = (d) => clamp(off(d) / W, 0.16, 1)
  const ease = (d) => { const t = clamp(1 - Math.abs(d - toe) / 6.4, 0, 1); return t * t * (1.6 - 0.6 * t) }
  const gapA = at(GAUGE - 0.1), gapB = at(GAUGE + 0.045), knee = at(0.25)
  // Blades, built with the points set for the main line: its blade lies closed and the curved one stands open.
  const main = { taper, slide: slide ? ease : null }
  const curved = { ...main, shift: (d) => hand * THROW * ease(d) }
  const zero = () => 0
  rail(M, zero, hand, ...span(toe, knee), 0.5, trkMain, main)
  rail(M, zero, hand, ...span(knee, gapA), 3, trkMain)
  rail(M, zero, hand, ...span(gapB, mainTo), 4, trkMain)
  rail(M, X, -hand, ...span(toe, knee), 0.5, trkBranch, curved)
  rail(M, X, -hand, ...span(knee, gapA), 0.8, trkBranch)
  rail(M, X, -hand, ...span(gapB, branchTo), 1.4, trkBranch)
  rail(M, X, hand, ...span(toe, branchTo), 1.1, trkBranch)
  // Check rails beside the frog
  const mid = at(GAUGE)
  rail(M, zero, -hand, mid - 2, mid + 2, 4, 9, { shift: () => hand * (W + 0.05) })
  rail(M, X, hand, mid - 2, mid + 2, 1, 9, { shift: () => -hand * (W + 0.05) })
}

export async function buildSolids(THREE) {
  const M = new Mesher(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3()
  const at = (x, y, d, rx = 0, ry = 0, rz = 0) => m4.compose(v.set(x, y, -d), q.setFromEuler(e.set(rx, ry, rz)), one)
  const box = (x, y, d, w, h, l, c, rough, metal, o = {}) => M.add(new THREE.BoxGeometry(w, h, l), at(x, y, d, o.rx, o.ry, o.rz), c, rough, metal, o)
  const breathe = breather()
  let seed = 7
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

  // ---- rails
  const zero = () => 0
  rail(M, zero, -1, LEFT_TOE, TOE, 5, 0)
  rail(M, zero, -1, TOE, BUFFER, 7, 9)
  rail(M, zero, 1, RIGHT_TOE, TOE, 5, 0)
  await breathe()
  points(M, leftX, LEFT_TOE, -1, -1, -44, -44, 0, 2, false)
  await breathe()
  points(M, rightX, RIGHT_TOE, -1, 1, -44, -36, 0, 3, false)
  await breathe()
  points(M, routeX, TOE, 1, 1, BUFFER, 74, 9, 1, true)
  for (const s of [-1, 1]) rail(M, routeX, s, 74, 230, 12, 1, { far: true })
  for (const x of [-4.6, -9.4, 14.2, 19]) for (const s of [-1, 1]) rail(M, () => x, s, x > 0 ? 8 : -44, 230, 40, 9, { far: true })
  await pause()

  // ---- sleepers: one timber per row wherever tracks run close enough to share it
  const DARK = [0.062, 0.054, 0.047]
  for (let d = -26; d < 96; d += 0.62) {
    await breathe()
    const spans = TRACKS.filter(([, a, b]) => d >= a && d <= b).map(([X]) => [X(d) - 1.3, X(d) + 1.3]).sort((a, b) => a[0] - b[0])
    const rows = []
    for (const s of spans) { const last = rows[rows.length - 1]; if (last && s[0] < last[1] - 0.35) last[1] = Math.max(last[1], s[1]); else rows.push([...s]) }
    for (const [a, b] of rows) {
      if (d > 52 && (a < -6 || a > 10)) continue
      const t = 0.7 + rand() * 0.75, far = d > 40
      const g = far ? new THREE.PlaneGeometry(b - a, 0.25).rotateX(-Math.PI / 2).translate(0, 0.06, 0) : new THREE.BoxGeometry(b - a + (rand() - 0.5) * 0.08, 0.12, 0.245 + rand() * 0.02)
      M.add(g, at((a + b) / 2 + (rand() - 0.5) * 0.05, -0.058 - rand() * 0.012, d + (rand() - 0.5) * 0.05, 0, (rand() - 0.5) * 0.02), DARK.map((k) => k * t), 0.42, 0)
    }
    // Base plates and clips under the running rails, near tracks only
    if (d < 34) for (const X of [zero, ...(d > TOE + 7 ? [routeX] : [])]) for (const s of [-1, 1]) {
      box(X(d) + s * (HG + W / 2), 0.004, d, 0.34, 0.018, 0.17, [0.05, 0.034, 0.026], 0.6, 0.2)
      for (const k of [-1, 1]) box(X(d) + s * (HG + W / 2) + k * 0.085, 0.026, d, 0.05, 0.036, 0.07, [0.06, 0.04, 0.03], 0.5, 0.3)
    }
  }
  await pause()

  // ---- the points machine: stretcher bars tie the blades together and move with them
  const IRON = [0.045, 0.047, 0.05]
  box(0.42, 0.075, TOE + 0.22, 2.5, 0.022, 0.06, [0.3, 0.3, 0.31], 0.35, 0.8, { slide: 1 })
  box(0.02, 0.075, TOE + 1.9, 1.32, 0.022, 0.05, [0.3, 0.3, 0.31], 0.35, 0.8, { slide: 0.55 })
  box(1.95, 0.17, TOE + 0.25, 0.62, 0.3, 0.85, IRON, 0.42, 0.3)
  box(1.95, 0.335, TOE + 0.25, 0.68, 0.03, 0.91, IRON, 0.35, 0.3)

  // ---- signal
  const S = SIGNAL, cyl = (r0, r1, h, x, y, d, c, rough, metal, o = {}) => M.add(new THREE.CylinderGeometry(r0, r1, h, o.seg ?? 14, 1, o.open ?? false, o.t0 ?? 0, o.tl ?? Math.PI * 2), at(x, y, d, o.rx, o.ry, o.rz), c, rough, metal, o)
  const BLACK = [0.012, 0.012, 0.013], back = S.d + 0.12
  box(S.x, -0.08, back, 0.62, 0.56, 0.62, [0.11, 0.11, 0.105], 0.7, 0)
  cyl(0.055, 0.075, 3.6, S.x, 1.95, back, [0.075, 0.08, 0.085], 0.4, 0.5)
  cyl(0.045, 0.075, 0.05, S.x, 3.77, back, IRON, 0.4, 0.5)
  for (const k of [-1, 1]) box(S.x + k * 0.17, 1.5, back + 0.34, 0.03, 2.7, 0.03, IRON, 0.45, 0.4)
  for (let k = 0; k < 9; k += 1) box(S.x, 0.4 + k * 0.29, back + 0.34, 0.34, 0.022, 0.022, IRON, 0.45, 0.4)
  box(S.x, 2.2, back + 0.36, 0.62, 0.03, 0.5, IRON, 0.6, 0.3)
  box(S.x - 0.34, 0.72, back - 0.05, 0.34, 0.52, 0.26, IRON, 0.45, 0.3)
  const plate = new THREE.Shape(), pw = 0.31, ph = 0.62
  plate.absarc(0, ph - pw, pw, 0, Math.PI); plate.absarc(0, -ph + pw, pw, Math.PI, Math.PI * 2)
  M.add(new THREE.ExtrudeGeometry(plate, { depth: 0.035, bevelEnabled: false, curveSegments: 10 }), at(S.x, (S.red + S.green) / 2, S.d + 0.02), BLACK, 0.5, 0)
  for (const y of [S.red, S.green]) {
    box(S.x, y, S.d + 0.14, 0.3, 0.3, 0.24, BLACK, 0.5, 0)
    cyl(0.155, 0.155, 0.06, S.x, y, S.d - 0.03, BLACK, 0.45, 0, { rx: Math.PI / 2, seg: 24, open: true })
    for (const flip of [1, -1]) M.add(new THREE.CylinderGeometry(0.18, 0.165, 0.36, 20, 1, true, Math.PI * 0.42, Math.PI * 1.16).scale(flip < 0 ? 0.97 : 1, 1, flip < 0 ? 0.97 : 1), at(S.x, y, S.d - 0.18, Math.PI / 2), BLACK, 0.45, 0, { flip })
  }

  // ---- buffer stop at the end of the wrong road
  const B = BUFFER
  for (const s of [-1, 1]) {
    box(s * HG, 0.62, B + 0.1, 0.1, 1.3, 0.13, RUST, 0.6, 0.2)
    box(s * HG, 0.5, B + 0.75, 0.09, 0.1, 1.75, RUST, 0.6, 0.2, { rx: -0.62 })
  }
  box(0, 1.08, B - 0.05, 2.5, 0.34, 0.22, [0.16, 0.15, 0.135], 0.6, 0)
  for (const s of [-1, 1]) M.add(new THREE.CircleGeometry(0.085, 20), at(s * 0.86, 1.08, B - 0.17), [0.2, 0.01, 0.01], 0.3, 0, { trk: 8 })

  // ---- overhead line portals, pacing the distance
  for (const d of [50, 92, 134]) {
    await breathe()
    const L = -7, Rr = 11.4, tint = [0.03, 0.033, 0.037]
    for (const x of [L, Rr]) { box(x, 3.6, d, 0.24, 7.4, 0.05, tint, 0.6, 0.3); for (const k of [-1, 1]) box(x + k * 0.12, 3.6, d, 0.025, 7.4, 0.24, tint, 0.6, 0.3) }
    for (const y of [6.7, 7.25]) box((L + Rr) / 2, y, d, Rr - L, 0.09, 0.09, tint, 0.6, 0.3)
    const n = 16, w = (Rr - L) / n
    for (let k = 0; k < n; k += 1) box(L + w * (k + 0.5), 6.975, d, Math.hypot(w, 0.55), 0.05, 0.05, tint, 0.6, 0.3, { rz: (k % 2 ? 1 : -1) * Math.atan2(0.55, w) })
  }
  // ---- stabled wagons: the big dark shapes that give the yard its scale
  const wall = new THREE.Shape()
  wall.moveTo(-1.42, 1.05); wall.lineTo(1.42, 1.05); wall.lineTo(1.42, 3.35); wall.quadraticCurveTo(0.9, 3.95, 0, 3.98); wall.quadraticCurveTo(-0.9, 3.95, -1.42, 3.35)
  const wagon = (x, d, c) => {
    M.add(new THREE.ExtrudeGeometry(wall, { depth: 12.4, bevelEnabled: false, curveSegments: 5 }), at(x, 0, d + 12.4), c, 0.55, 0)
    box(x, 0.93, d + 6.2, 2.5, 0.26, 12.9, IRON, 0.6, 0.2)
    const s = x > 0 ? -1 : 1
    for (let k = 0; k <= 9; k += 1) box(x + s * 1.44, 2.2, d + 0.1 + k * 1.355, 0.07, 2.3, 0.09, c.map((v) => v * 1.25), 0.5, 0)
    for (const b of [1.6, 3.5, 8.9, 10.8]) { cyl(0.46, 0.46, 0.12, x + s * 0.76, 0.6, d + b, IRON, 0.4, 0.5, { rz: Math.PI / 2, seg: 16 }); box(x + s * 0.98, 0.66, d + b, 0.1, 0.24, 0.42, IRON, 0.6, 0.2) }
    for (const k of [-0.87, 0.87]) cyl(0.21, 0.21, 0.5, x + k, 0.98, d - 0.2, IRON, 0.35, 0.6, { rx: Math.PI / 2, seg: 14 })
  }
  for (let k = 0; k < 4; k += 1, await breathe()) wagon(14.2, 37 + k * 13.7, k === 2 ? [0.07, 0.045, 0.035] : [0.045, 0.05, 0.055])
  for (let k = 0; k < 4; k += 1, await breathe()) wagon(-9.4, 25 + k * 13.7, k === 1 ? [0.05, 0.055, 0.06] : [0.065, 0.045, 0.038])

  // ---- loose stones, so the ballast near the lens has real edges
  const shapes = [0, 1, 2, 3].map(() => { const g = new THREE.IcosahedronGeometry(1, 0), a = g.attributes.position, j = [0, 0, 0].map(() => rand() * 9); for (let k = 0; k < a.count; k += 1) { const f = 0.8 + 0.35 * Math.sin(a.getX(k) * 3.1 + j[0]) * Math.sin(a.getY(k) * 2.7 + j[1] + a.getZ(k) * 3.7); a.setXYZ(k, a.getX(k) * f, a.getY(k) * f * 0.62, a.getZ(k) * f) } g.computeVertexNormals(); return g })
  for (let k = 0; k < 1200; k += 1) {
    await breathe()
    const d = -20 + 34 * rand(), x = -3.4 + 6 * rand(), r = 0.02 + 0.024 * rand() * rand(), row = Math.abs((((d + 26) / 0.62) % 1) - 0.5) < 0.27
    if (!row && Math.abs(x) < 1.35) continue
    if (Math.abs(Math.abs(x) - HG - 0.04) < 0.12) continue
    const t = 0.5 + rand() * 0.9
    M.add(shapes[k & 3].clone().scale(r, r, r), at(x, Math.abs(x) < 1.5 || x < -3.1 ? -0.012 : -0.08 - 0.11 * Math.min(1, Math.abs(Math.abs(x) - 1.45)), d, rand() * 0.6, rand() * 6, rand() * 0.6), [0.17 * t, 0.165 * t, 0.16 * t], 0.32, 0)
  }
  await pause()
  return M.build(THREE)
}

/** Ground with the ballast bed raised under the tracks and wet cesses between them. aG = (offset from the pulse route, bed 0..1). */
export function buildGround(THREE) {
  const xs = [], ds = []
  for (let x = -90; x < 90; x += Math.abs(x) > 24 ? 9 : x > -7 && x < 12 ? 0.42 : 1.1) xs.push(x)
  for (let d = -27; d < 420; d += d < 40 ? 1 : d < 90 ? 4 : 40) ds.push(d)
  const P = [], G = [], I = []
  for (const d of ds) for (const x of xs) {
    let near = 99
    for (const [X, a, b] of TRACKS) if (d >= a - 1 && d <= b + 1) near = Math.min(near, Math.abs(x - X(d)))
    const t = clamp((near - 1.45) / 1.15, 0, 1), bed = 1 - t * t * (3 - 2 * t)
    P.push(x, -0.31 + 0.285 * bed, -d); G.push(x - routeX(d), bed)
  }
  const n = xs.length
  for (let r = 0; r < ds.length - 1; r += 1) for (let c = 0; c < n - 1; c += 1) { const a = r * n + c, b = a + n; I.push(a, a + 1, b, a + 1, b + 1, b) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('aG', new THREE.Float32BufferAttribute(G, 2))
  g.setIndex(I)
  return g
}
