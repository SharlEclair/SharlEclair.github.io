/**
 * Route of the bead in ?sql=loop-machine. Pure numbers, no three.js: rails, camera and bead all read from here.
 * The bead travels on one vertical axis (x = z = 0) through an aperture in each deck; the decks are centred behind it (DECK_Z).
 * Legs: ASK > SAFETY CHECK (0), SAFETY CHECK > RUN (1), RUN > diagnose > fix > SAFETY CHECK (2, the brass loop), RUN > ANSWER (3).
 */
export const Y = [4.95, 3.3, 1.65, 0] // top face of each deck
export const TH = 0.24
export const R = 1.9
export const DECK_Z = -0.7
export const HOLE = 0.42
export const BEAD = 0.17
export const WIRE = 0.021
const REST = 0.22 // height of the waiting bead's centre above a deck

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Drops through the deck on the axis, swings out onto a flat coil at mid height, curls back in and drops onto the next deck. */
export const COIL = [0.3, 0.8] // the part of the way that has wires under it
function coil(i, a0, turns) {
  const out = [], top = Y[i] + REST, rim = Y[i + 1] + 0.98, foot = Y[i + 1] + 0.62, end = Y[i + 1] + REST
  for (let k = 0; k <= 600; k += 1) {
    const t = k / 600, r = 0.5 * smooth(0.1, 0.34, t) * smooth(0.99, 0.76, t), a = a0 + turns * TAU * (t - 0.3) / 0.5
    const y = t < 0.3 ? top + (rim - top) * (t / 0.3) : t < 0.8 ? rim + (foot - rim) * ((t - 0.3) / 0.5) : foot + (end - foot) * ((t - 0.8) / 0.2)
    out.push({ t, p: [r * Math.cos(a), y, r * Math.sin(a)], side: [Math.cos(a), 0, Math.sin(a)] })
  }
  // round the corners of y(t): three running means, the ends held by odd reflection
  let y = Float64Array.from(out, (q) => q.p[1])
  const n = 600, w = 18, v = (k) => (k < 0 ? 2 * y[0] - y[-k] : k > n ? 2 * y[n] - y[2 * n - k] : y[k])
  for (let pass = 0; pass < 3; pass += 1) {
    const next = new Float64Array(n + 1)
    let sum = 0
    for (let k = -w; k <= w; k += 1) sum += v(k)
    for (let k = 0; k <= n; k += 1) { next[k] = sum / (2 * w + 1); sum += v(k + w + 1) - v(k - w) }
    y = next
  }
  out.forEach((q, k) => { q.p[1] = y[k] })
  return out
}
function loop() {
  const a = Y[2] + REST, b = Y[1] + REST
  const c = [[-0.7, a, 0], [0, a, 0], [0.7, a, 0.03], [1.4, a, 0.12], [2.08, a + 0.04, 0.24], [2.62, a + 0.26, 0.33], [2.88, a + 0.6, 0.36], [2.88, b - 0.6, 0.36], [2.62, b - 0.26, 0.33], [2.08, b - 0.04, 0.24], [1.4, b, 0.12], [0.7, b, 0.03], [0, b, 0], [-0.7, b, 0]]
  const out = []
  for (let i = 1; i < c.length - 2; i += 1) for (let k = 0; k < 60; k += 1) {
    const t = k / 60, t2 = t * t, t3 = t2 * t
    out.push({ p: [0, 1, 2].map((n) => 0.5 * (2 * c[i][n] + (c[i + 1][n] - c[i - 1][n]) * t + (2 * c[i - 1][n] - 5 * c[i][n] + 4 * c[i + 1][n] - c[i + 2][n]) * t2 + (3 * c[i][n] - c[i - 1][n] - 3 * c[i + 1][n] + c[i + 2][n]) * t3)) })
  }
  out.push({ p: [0, b, 0] })
  for (let n = 0; n < 40; n += 1) for (let i = 1; i < out.length - 1; i += 1) out[i].p = out[i].p.map((v, j) => 0.25 * out[i - 1].p[j] + 0.5 * v + 0.25 * out[i + 1].p[j])
  return out
}

/** Even arc length samples with tangent, side (across the two wires) and drop (from the bead toward the wires). */
function finish(raw, step = 0.022) {
  const L = [0]
  for (let i = 1; i < raw.length; i += 1) L.push(L[i - 1] + Math.hypot(...raw[i].p.map((v, j) => v - raw[i - 1].p[j])))
  const len = L[L.length - 1], n = Math.ceil(len / step), s = []
  for (let k = 0, i = 0; k <= n; k += 1) {
    const d = (k / n) * len
    while (i < raw.length - 2 && L[i + 1] < d) i += 1
    const t = clamp((d - L[i]) / (L[i + 1] - L[i] || 1)), A = raw[i], B = raw[i + 1]
    s.push({ at: A.t, p: A.p.map((v, j) => v + (B.p[j] - v) * t), side: A.side && A.side.map((v, j) => v + (B.side[j] - v) * t) })
  }
  s.forEach((q, k) => {
    const A = s[Math.max(0, k - 1)].p, B = s[Math.min(n, k + 1)].p
    q.t = norm(B.map((v, j) => v - A[j]))
    const w = smooth(0.25, 0.9, Math.abs(q.t[1]))
    const want = q.side ?? [w, 0, 1 - w] // on the climb the wires stand left and right of the bead
    const k2 = dot(want, q.t)
    q.side = norm(want.map((v, j) => v - q.t[j] * k2))
    q.drop = [0 + q.t[0] * q.t[1], -1 + q.t[1] * q.t[1], q.t[2] * q.t[1]].map((v) => v * 0.12)
  })
  return { len, n, s }
}
export const LEGS = [finish(coil(0, 2.6, 1.2)), finish(coil(1, 2.9, 1.2)), finish(loop()), finish(coil(2, 2.6, 1.2))]
export const wires = (q) => {
  const w = Math.sqrt((BEAD + WIRE) ** 2 - dot(q.drop, q.drop))
  return [1, -1].map((k) => q.p.map((v, j) => v + q.drop[j] + q.side[j] * w * k))
}
const along = (leg, y) => leg.s.findIndex((q) => q.p[0] > 2 && q.p[1] >= y)
export const DIAG = along(LEGS[2], 2.26), FIX = along(LEGS[2], 3.02)

// ---------------------------------------------------------------- the whole trip, in order
const TRIP = [0, 1, 2, 1, 3]
const START = [0]
TRIP.forEach((l, i) => START.push(START[i] + LEGS[l].len))
const at = (i, f) => START[i] + f * LEGS[TRIP[i]].len
export const T = { ask: 0.05, gauge: 0.155, go: 0.19, fail: 0.3, leave: 0.36, diag: 0.43, fix: 0.525, again: 0.62, pass: 0.69, land: 0.86 }
const KEYS = [
  [0, 0], [T.ask, 0], [T.gauge, at(1, 0)], [T.go, at(1, 0)], [T.fail, at(2, 0)], [T.leave, at(2, 0)], [T.diag, at(2, DIAG / LEGS[2].n)], [0.46, at(2, DIAG / LEGS[2].n) + 0.03],
  [T.fix, at(2, FIX / LEGS[2].n)], [0.56, at(2, FIX / LEGS[2].n) + 0.02], [T.again, at(3, 0)], [0.632, at(3, 0) + 0.02], [T.pass, at(4, 0)], [T.land, START[5]], [1, START[5]],
]
// monotone cubic: the bead never backs up and every stop is soft
const D = KEYS.slice(1).map((k, i) => (k[1] - KEYS[i][1]) / (k[0] - KEYS[i][0]))
const M = KEYS.map((_, i) => (i === 0 || i === KEYS.length - 1 || D[i - 1] < 1.5 || D[i] < 1.5 ? 0 : (2 * D[i - 1] * D[i]) / (D[i - 1] + D[i])))
export function travel(p) {
  let i = 0
  while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i += 1
  const h = KEYS[i + 1][0] - KEYS[i][0], t = clamp((p - KEYS[i][0]) / h), t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * KEYS[i][1] + (t3 - 2 * t2 + t) * h * M[i] + (3 * t2 - 2 * t3) * KEYS[i + 1][1] + (t3 - t2) * h * M[i + 1]
}
// rolling, summed once along the trip so that any p can be read directly
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
let q = [0.2, 0, 0.14, 0.97]
const ROLL = TRIP.map((l) => {
  const leg = LEGS[l], ang = leg.len / leg.n / BEAD / 2.6
  return leg.s.map((c, k) => {
    if (k) { const ax = norm(cross(c.drop[1] < -0.01 ? c.drop.map((v) => -v) : cross(c.t, c.side), c.t)); q = mul([...ax.map((v) => v * Math.sin(ang / 2)), Math.cos(ang / 2)], q); const m = Math.hypot(...q); q = q.map((v) => v / m) }
    return q
  })
})
/** Bead position and roll at scroll p, written into out.pos (Vector3) and out.quat (Quaternion). */
export function beadAt(p, out) {
  const s = travel(p)
  let i = 0
  while (i < TRIP.length - 1 && s > START[i + 1]) i += 1
  const leg = LEGS[TRIP[i]], f = clamp((s - START[i]) / leg.len) * leg.n, k = Math.min(leg.n - 1, Math.floor(f)), t = f - k
  const a = leg.s[k].p, b = leg.s[k + 1].p, qa = ROLL[i][k], qb = ROLL[i][k + 1]
  out.pos.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
  out.quat.set(qa[0] + (qb[0] - qa[0]) * t, qa[1] + (qb[1] - qa[1]) * t, qa[2] + (qb[2] - qa[2]) * t, qa[3] + (qb[3] - qa[3]) * t).normalize()
}
