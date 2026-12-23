/**
 * Geometry of ?sql=loop-machine. Every part carries aM (palette index, see loop-machine-look.js) and aG (grain: centre x, centre z, 1 = turned
 * about that centre; or direction x, z, 2 = brushed along it), so all static metal of a deck is one mesh with one material.
 * Deck parts are in deck space: origin on the bead axis at the deck's top face, x right, y up, z toward the viewer.
 */
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TH, R, DECK_Z, HOLE, BEAD, WIRE, LEGS, DIAG, FIX, Y, COIL, wires } from './loop-machine-path.js'

export const BODY = 0, CUT = 1, BRASS = 2, STEEL = 3, DARK = 4, STONE = 5, LEAF = 6
const TAU = Math.PI * 2, RAD = Math.PI / 180
const lerp = (a, b, t) => a + (b - a) * t
const pause = () => new Promise((r) => setTimeout(r))
export const FLOOR = -TH - 0.2

const rim = (deg, r = R - 0.2) => [r * Math.cos(deg * RAD), DECK_Z + r * Math.sin(deg * RAD)]
export const POSTS = [rim(160), rim(232), rim(308), rim(-15)]
// gears: deck, x, z, teeth, turn per pass, phase. One module everywhere: pitch radius = teeth / 60
export const PITCH = 1 / 60
const mesh = (d, x, z, n, turn, deg, n2) => {
  const l = (n + n2) * PITCH, a = deg * RAD
  return [[d, x, z, n, turn, 0], [d, x + l * Math.cos(a), z + l * Math.sin(a), n2, (-turn * n) / n2, Math.PI - a - Math.PI / n2 - (a * n) / n2]]
}
export const GEARS = [
  ...mesh(0, -1.02, -0.78, 30, 0.55, 78, 14), ...mesh(0, 1.08, -0.62, 20, -0.7, 62, 14),
  ...mesh(1, -1.08, -0.98, 20, 0.8, 20, 14),
  ...mesh(2, -1.1, -0.72, 20, -0.7, 72, 14), ...mesh(2, 0.98, -1.18, 30, 0.45, 160, 14),
  ...mesh(3, -1.0, -0.7, 30, 0.6, 66, 20), ...mesh(3, 1.05, -0.5, 30, -0.5, 100, 14),
]
export const GAUGE = [-1.02, 0.12]
export const LAMP = [-0.52, 0.66]
export const PAWL = [-0.8, -0.34]
const BRIDGES = [ // deck, from x z, to x z, width
  [0, -1.02, -0.78, -0.2, -1.55, 0.2], [0, 1.08, -0.62, 0.5, -1.4, 0.17], [1, -1.08, -0.98, -0.1, -1.6, 0.19], [1, 0.7, -1.5, 1.32, -0.72, 0.2],
  [2, 0.98, -1.18, 0.1, -1.6, 0.2], [2, -1.1, -0.72, -0.6, -1.5, 0.17], [3, -1.0, -0.7, -0.25, -1.5, 0.2], [3, 1.05, -0.5, 0.35, -1.45, 0.2],
]
const SCREWS = [ // deck, x, z, radius
  [0, 0.86, 0.62, 0.075], [0, -0.72, 0.72, 0.075], [0, 1.42, 0.02, 0.055], [1, 0.8, 0.7, 0.075], [1, -0.3, 1.0, 0.055], [1, 1.3, -0.3, 0.06], [2, 0.72, 0.75, 0.075], [2, 1.22, 0.52, 0.055],
  [2, -1.38, 0.1, 0.055], [3, 0.85, 0.62, 0.075], [3, -0.8, 0.62, 0.075], [3, 1.36, 0.1, 0.055],
]

export function makeParts(THREE) {
  // ---------------------------------------------------------------- helpers
  /** Keeps position, normal, uv (the neutral corner of the atlas) and adds the material tags. cut: palette index of the 45 degree chamfers. */
  function tag(g, m, { cut = -1, grain = [0, 0, 0] } = {}) {
    if (g.index) g = g.toNonIndexed()
    const n = g.attributes.normal, c = n.count, aM = new Float32Array(c), aG = new Float32Array(c * 3), uv = new Float32Array(c * 2)
    for (let i = 0; i < c; i += 1) {
      const y = Math.abs(n.getY(i))
      aM[i] = cut >= 0 && y > 0.3 && y < 0.95 ? cut : m
      if (y > 0.95) aG.set(grain, i * 3)
      uv[i * 2] = 0.002; uv[i * 2 + 1] = 0.002
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setAttribute('aM', new THREE.BufferAttribute(aM, 1))
    g.setAttribute('aG', new THREE.BufferAttribute(aG, 3))
    return g
  }
  /** Smooth normals across edges flatter than `angle`, on a non indexed geometry (three's own version hashes strings, this one numbers). */
  function crease(g, angle) {
    const p = g.attributes.position.array, c = p.length / 3, face = new Float32Array(p.length), out = new Float32Array(p.length), next = new Int32Array(c), at = new Int32Array(c), head = new Map(), min = Math.cos(angle)
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2]
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1
      for (let j = i; j < i + 9; j += 3) { face[j] = x / l; face[j + 1] = y / l; face[j + 2] = z / l }
    }
    for (let v = 0; v < c; v += 1) {
      const k = Math.round(p[v * 3] * 1e4) + 65536 + (Math.round(p[v * 3 + 1] * 1e4) + 65536) * 131072 + (Math.round(p[v * 3 + 2] * 1e4) + 65536) * 17179869184
      const h = head.get(k)
      at[v] = h ?? v
      if (h === undefined) { head.set(k, v); next[v] = -1 } else { next[v] = next[h]; next[h] = v }
    }
    for (let v = 0; v < c; v += 1) {
      const a = v * 3
      let x = 0, y = 0, z = 0
      for (let w = at[v]; w >= 0; w = next[w]) { const b = w * 3; if (face[a] * face[b] + face[a + 1] * face[b + 1] + face[a + 2] * face[b + 2] > min) { x += face[b]; y += face[b + 1]; z += face[b + 2] } }
      const l = Math.hypot(x, y, z) || 1
      out[a] = x / l; out[a + 1] = y / l; out[a + 2] = z / l
    }
    g.setAttribute('normal', new THREE.BufferAttribute(out, 3))
    return g
  }
  const hole = (r, x = 0, z = 0) => { const h = new THREE.Path(); h.absarc(x, -z, r, 0, TAU, true); return h }
  /** Shape drawn as (x, -z), standing between y0 and y1 with a chamfer. */
  const plate = (shape, y0, y1, ch, seg = 32, angle = 0.4) => crease(new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * ch, bevelThickness: ch, bevelSize: ch, bevelOffset: -ch, bevelSegments: 1, curveSegments: seg })
    .translate(0, 0, ch).rotateX(-Math.PI / 2).translate(0, y0, 0), angle)
  const lathe = (pts, seg = 32, angle = 0.4) => crease(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg).toNonIndexed(), angle)
  /** Ring with a chamfered rectangular section. */
  const band = (r0, r1, y0, y1, c = 0.012, seg = 48) => lathe([[r0 + c, y0], [r1 - c, y0], [r1, y0 + c], [r1, y1 - c], [r1 - c, y1], [r0 + c, y1], [r0, y1 - c], [r0, y0 + c], [r0 + c, y0]], seg)
  const rod = (a, b, r, seg = 10) => {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length()
    return new THREE.CylinderGeometry(r, r, l, seg).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a)
  }
  const turned = [0, 0, 1]
  const shift = (g, x, y, z) => { // moves a tagged part and its grain centre together
    const a = g.attributes.aG
    for (let i = 0; i < a.count; i += 1) if (a.getZ(i) === 1) a.setXYZ(i, a.getX(i) + x, a.getY(i) + z, 1)
    return g.translate(x, y, z)
  }
  /** Round tube along points, as triangles with smooth normals. */
  function tube(pts, r, seg = 8) {
    const pos = [], nor = [], n = pts.length, T = new THREE.Vector3(), U = new THREE.Vector3(0.3, 0.5, 0.8), V = new THREE.Vector3(), ring = []
    for (let i = 0; i < n; i += 1) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      U.addScaledVector(T, -U.dot(T)).normalize()
      V.crossVectors(T, U)
      ring.push(Array.from({ length: seg }, (_, j) => { const c = Math.cos((j / seg) * TAU), s = Math.sin((j / seg) * TAU); return [U.x * c + V.x * s, U.y * c + V.y * s, U.z * c + V.z * s] }))
    }
    const v = (i, j) => { const m = ring[i][j % seg]; nor.push(...m); pos.push(pts[i][0] + m[0] * r, pts[i][1] + m[1] * r, pts[i][2] + m[2] * r) }
    for (let i = 0; i < n - 1; i += 1) for (let j = 0; j < seg; j += 1) { v(i, j); v(i, j + 1); v(i + 1, j); v(i, j + 1); v(i + 1, j + 1); v(i + 1, j) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    return g
  }

  // ---------------------------------------------------------------- small fittings
  const screw = (r) => tag(lathe([[0.001, 0.02], [r * 0.42, 0.02], [r * 0.42, 0.045], [r * 0.5, 0.055], [r - 0.014, 0.055], [r, 0.042], [r, 0]].reverse(), 20), STEEL, { grain: turned })
  const stone = (r) => [tag(band(r, r * 1.75, 0, 0.035, 0.008, 24), BRASS, { grain: turned }), tag(lathe([[r, 0], [r, 0.02], [r * 0.75, 0.034], [0.001, 0.036]], 20, 1.2), STONE)]
  const stadium = (x0, z0, x1, z1, w) => {
    const s = new THREE.Shape(), a = Math.atan2(-(z1 - z0), x1 - x0)
    s.absarc(x0, -z0, w, a + Math.PI / 2, a + Math.PI * 1.5, false)
    s.absarc(x1, -z1, w * 0.86, a - Math.PI / 2, a + Math.PI / 2, false)
    return s
  }

  // ---------------------------------------------------------------- decks
  /** One deck with everything on it that does not move by itself. */
  function* deck(i) {
    const s = new THREE.Shape()
    s.absarc(0, -DECK_Z, R, 0, TAU, false)
    if (i < 3) s.holes.push(hole(i ? HOLE : 0.3))
    const d = tag(plate(s, -TH, 0, 0.036, 64), BODY, { cut: CUT, grain: [0, DECK_Z, 1] })
    // atlas coordinates: the top face reads its own quadrant (soft shadows, scale lines), the rim reads its name strip
    const p = d.attributes.position, n = d.attributes.normal, uv = d.attributes.uv
    for (let k = 0; k < p.count; k += 1) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k) - DECK_Z
      if (n.getY(k) > 0.95) uv.setXY(k, ((i & 1) + 0.5 + x / 3.9) / 2, 1 - ((i >> 1) + 0.5 + z / 3.9) * (1024 / 2208))
      else if (Math.abs(n.getY(k)) < 0.3 && Math.hypot(x, z) > R - 0.06) {
        const u = Math.min(1, Math.max(0, (Math.atan2(x, z) - 0.15) / 1.22 + 0.5)), v = (y + TH - 0.036) / (TH - 0.072)
        uv.setXY(k, ((i & 1) + 0.004 + u * 0.992) / 2, (((1 - (i >> 1)) + 0.06 + 0.88 * v) * 80) / 2208)
      }
    }
    yield d
    // a polished land around the working area and a rail of steps near the rim
    yield shift(tag(band(R - 0.105, R - 0.075, -0.01, 0.014, 0.005, 96), CUT, { grain: turned }), 0, 0, DECK_Z)
    for (const [dk, x0, z0, x1, z1, w] of BRIDGES) if (dk === i) {
      const l = Math.hypot(x1 - x0, z1 - z0)
      yield tag(plate(stadium(x0, z0, x1, z1, w), 0.14, 0.215, 0.016, 14), DARK, { cut: CUT, grain: [(x1 - x0) / l, (z1 - z0) / l, 2] })
      yield tag(lathe([[0.07, 0], [0.07, 0.15]], 14).translate(x1, 0, z1), STEEL)
      for (const g of stone(0.045)) yield shift(g, x0, 0.212, z0)
      yield shift(screw(0.07), x1, 0.212, z1)
    }
    for (const [dk, x, z, r] of SCREWS) if (dk === i) yield shift(screw(r), x, 0, z)
    for (const [x, z] of POSTS) {
      yield shift(tag(band(0.036, 0.085, 0, 0.05, 0.012, 24), BRASS, { grain: turned }), x, 0, z)
      if (i === 0) yield shift(tag(lathe([[0.07, 0.03], [0.07, 0.1], [0.05, 0.13], [0.001, 0.135]], 20), STEEL, { grain: turned }), x, 0, z)
      if (i === 3) yield shift(tag(lathe([[0.1, FLOOR], [0.1, FLOOR + 0.06], [0.055, FLOOR + 0.1], [0.055, -TH]], 20), STEEL), x, 0, z)
    }
    if (i === 0) { // the funnel the bead waits in
      yield tag(lathe([[0.2, -TH - 0.05], [0.4, -TH - 0.05], [0.4, -TH]], 40), BRASS)
      yield tag(lathe([[0.4, 0], [0.4, 0.045], [0.385, 0.06], [0.33, 0.06], [0.31, 0.045], [0.2, 0.0], [0.186, -0.03], [0.186, -TH - 0.05]], 56, 0.35), BRASS, { grain: turned })
      yield tag(band(0.46, 0.5, 0, 0.02, 0.006), STEEL, { grain: turned })
    }
    if (i === 1) { // iris housing: the blades lie between these two rings
      yield tag(lathe([[HOLE, 0.02], [HOLE, -TH]], 48), DARK)
      yield tag(band(HOLE + 0.02, 0.7, 0.075, 0.115, 0.014, 64), DARK, { cut: CUT, grain: turned })
      for (let k = 0; k < 6; k += 1) yield shift(screw(0.032), 0.63 * Math.cos(k * TAU / 6 + 0.3), 0.108, 0.63 * Math.sin(k * TAU / 6 + 0.3))
      // the gauge
      const [gx, gz] = GAUGE
      yield shift(tag(band(0.25, 0.3, 0, 0.09, 0.014), BRASS, { grain: turned }), gx, 0, gz)
      yield shift(tag(lathe([[0.25, 0.03], [0.001, 0.031]], 40), DARK, { grain: turned }), gx, 0, gz)
      for (let k = 0; k <= 8; k += 1) {
        const a = (-215 + k * 31) * RAD, l = k % 4 ? 0.035 : 0.06
        yield tag(new THREE.BoxGeometry(l, 0.008, 0.01).translate(0.228 - l / 2, 0.036, 0).rotateY(-a).translate(gx, 0, gz), CUT)
      }
      yield shift(tag(lathe([[0.035, 0.03], [0.035, 0.07], [0.001, 0.075]], 16), BRASS), gx, 0, gz)
    }
    if (i === 2) {
      yield tag(lathe([[HOLE - 0.02, -TH], [HOLE - 0.02, 0.03], [HOLE, 0.045], [HOLE + 0.08, 0.045], [HOLE + 0.1, 0.03], [HOLE + 0.1, 0]].reverse(), 56), STEEL, { grain: turned })
      const [lx, lz] = LAMP
      yield shift(tag(lathe([[0.112, 0.06], [0.118, 0.075], [0.15, 0.07], [0.17, 0.045], [0.185, 0]].reverse(), 40), BRASS), lx, 0, lz)
      yield shift(tag(lathe([[0.1, 0], [0.1, 0.165], [0.085, 0.18], [0.001, 0.18]].reverse(), 24), STEEL, { grain: turned }), PAWL[0], 0, PAWL[1])
    }
    if (i === 3) { // the seat
      yield tag(lathe([[0.6, 0], [0.6, 0.035], [0.585, 0.05], [0.44, 0.05]], 64), DARK, { cut: CUT, grain: turned })
      yield tag(lathe([[0.385, 0.05], [0.38, 0.085], [0.3, 0.092], [0.26, 0.086], [0.2, 0.068], [0.12, 0.054], [0.001, 0.049]], 64, 0.35), BRASS, { grain: turned })
    }
  }

  const gear = (n) => {
    const rp = n * PITCH, a = 0.019, s = new THREE.Shape()
    for (let k = 0; k < n; k += 1) {
      const c = (k / n) * TAU, w = TAU / n
      for (const [da, r] of [[-0.36, rp - a - 0.004], [-0.14, rp + a], [0.14, rp + a], [0.36, rp - a - 0.004]]) {
        const x = r * Math.cos(c + da * w), y = r * Math.sin(c + da * w)
        k || da > -0.36 ? s.lineTo(x, y) : s.moveTo(x, y)
      }
    }
    if (n > 14) for (let k = 0; k < 5; k += 1) { // spokes
      const h = new THREE.Path(), r0 = rp * 0.34, r1 = rp * 0.74, g = (r) => 0.03 / r, b = (k / 5) * TAU, e = b + TAU / 5
      h.absarc(0, 0, r1, b + g(r1), e - g(r1), false)
      h.absarc(0, 0, r0, e - g(r0), b + g(r0), true)
      s.holes.push(h)
    }
    s.holes.push(hole(0.028))
    const m = n === 14 ? STEEL : BRASS
    return mergeGeometries([tag(plate(s, 0.045, 0.1, 0.007, 10, 0.3), m, { grain: turned }), tag(lathe([[0.028, 0], [0.028, 0.14], [0.001, 0.145]], 12), STEEL), tag(band(0.028, 0.06, 0.03, 0.125, 0.008, 20), m === STEEL ? BRASS : STEEL, { grain: turned })])
  }

  const post = () => { // unit height, stretched between two decks
    const g = tag(lathe([[0.034, 0], [0.034, 1]], 14), STEEL)
    return g
  }
  /** Crescent leaf; its pivot is at the origin and it lies along the ring when open. */
  const blade = () => {
    const s = new THREE.Shape(), r = 0.56, w = 0.085, e = 2.0
    s.absarc(-r, 0, r + w, -0.12, e, false)
    s.absarc(-r, 0, r - w, e - 0.1, -0.12, true)
    return tag(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2), LEAF, { grain: [-r, 0, 1] })
  }
  /** Fork that holds the bead; its pivot is at the origin, the bead sits at +x * reach. */
  const reach = Math.hypot(...PAWL)
  const pawl = () => {
    const s = new THREE.Shape(), r = BEAD + 0.02
    s.moveTo(-0.06, -0.075); s.lineTo(reach - 0.26, -0.055)
    s.quadraticCurveTo(reach - 0.2, -0.2, reach - 0.02, -r - 0.075); s.lineTo(reach + 0.05, -r - 0.045); s.lineTo(reach + 0.03, -r)
    s.absarc(reach, 0, r, -Math.PI / 2 + 0.2, Math.PI / 2 - 0.2, true)
    s.lineTo(reach + 0.05, r + 0.045); s.lineTo(reach - 0.02, r + 0.075)
    s.quadraticCurveTo(reach - 0.2, 0.2, reach - 0.26, 0.055); s.lineTo(-0.06, 0.075)
    s.absarc(-0.06, 0, 0.075, Math.PI / 2, Math.PI * 1.5, false)
    return mergeGeometries([tag(plate(s, 0.18, 0.245, 0.012, 20, 0.3), STEEL, { cut: CUT, grain: [1, 0, 2] }), ...stone(0.04).map((g) => shift(g, 0, 0.242, 0))])
  }
  const needle = () => tag(new THREE.BoxGeometry(0.2, 0.008, 0.014).translate(0.07, 0.058, 0), CUT)

  // ---------------------------------------------------------------- rails
  function* rail(leg, k0, k1, m, r = WIRE, every = 16) {
    const a = [], b = []
    for (let k = k0; k <= k1; k += 1) { const [p, q] = wires(leg.s[k]); a.push(p); b.push(q) }
    yield tag(tube(a, r), m)
    yield tag(tube(b, r), m)
    const T = new THREE.Vector3(), S = new THREE.Vector3(), B = new THREE.Vector3()
    for (let k = k0 + 5; k <= k1 - 4; k += every) { // cradle ties under the bead
      const q = leg.s[k], [p1, p2] = wires(q), o = BEAD + 0.025
      B.crossVectors(T.set(...q.t), S.set(...q.side)).normalize()
      if (-B.y - 0.35 * B.z < 0) B.negate()
      const at = (s, d) => [0, 1, 2].map((j) => q.p[j] + S.getComponent(j) * s + B.getComponent(j) * d)
      yield tag(tube([p1, at(0.11, o), at(-0.11, o), p2], 0.0095, 5), m)
    }
  }
  const kAt = (leg, f) => leg.s.findIndex(f)
  function* coils() {
    for (const [l, i] of [[0, 1], [1, 2], [3, 3]]) {
      const leg = LEGS[l], k0 = kAt(leg, (q) => q.at >= COIL[0]), k1 = kAt(leg, (q) => q.at >= COIL[1])
      yield* rail(leg, k0, k1, CUT, WIRE, 22)
      for (const k of [k0, Math.round(lerp(k0, k1, 0.17)), Math.round(lerp(k0, k1, 0.45)), k1]) { // legs and end caps
        const [a, b] = wires(leg.s[k]), o = Math.hypot(a[0], a[2]) > Math.hypot(b[0], b[2]) ? a : b
        yield tag(rod([o[0], Y[i], o[2]], o, 0.012, 8), STEEL)
        yield tag(band(0.012, 0.034, Y[i] + [0, 0.112, 0, 0][i], Y[i] + [0, 0.15, 0.035, 0.035][i], 0.006, 16).translate(o[0], 0, o[2]), BRASS)
        if (k === k0 || k === k1) for (const w of [a, b]) yield tag(new THREE.SphereGeometry(WIRE * 1.7, 12, 8).translate(...w), BRASS)
      }
    }
  }
  const D = LEGS[2]
  const gateEnd = kAt(D, (q) => q.p[0] > 0.66)
  function* detour() {
    yield* rail(D, gateEnd + 1, D.s.findLastIndex((q) => q.p[0] > 0.25), BRASS, WIRE * 1.12, 26)
  }
  const gate = () => mergeGeometries([...rail(D, kAt(D, (q) => q.p[0] > 0.2), gateEnd, BRASS, WIRE * 1.12, 12)])

  // ---------------------------------------------------------------- the stand beside the stack
  const frame = (k) => { // y along the rail, x across the wires
    const q = D.s[k], y = new THREE.Vector3(...q.t), x = new THREE.Vector3(...q.side), z = new THREE.Vector3().crossVectors(x, y)
    return new THREE.Matrix4().makeBasis(x, y, z).setPosition(...q.p)
  }
  const at = { diag: frame(DIAG), fix: frame(FIX) }
  const MAST = [2.98, -0.14]
  function* stand() {
    const [mx, mz] = MAST, top = 3.75
    yield shift(tag(lathe([[0.4, FLOOR], [0.4, FLOOR + 0.07], [0.37, FLOOR + 0.1], [0.07, FLOOR + 0.12], [0.06, FLOOR + 0.2]], 56), DARK, { cut: CUT, grain: turned }), mx, 0, mz)
    yield tag(rod([mx, FLOOR + 0.1, mz], [mx, top, mz], 0.032, 14), STEEL)
    yield shift(tag(lathe([[0.034, top], [0.055, top + 0.01], [0.055, top + 0.05], [0.03, top + 0.08], [0.001, top + 0.085]], 20), BRASS), mx, 0, mz)
    // diagnose: a ring the bead passes through
    yield tag(band(0.262, 0.33, -0.05, 0.05, 0.014, 56).applyMatrix4(at.diag), STEEL)
    yield tag(band(0.33, 0.352, -0.02, 0.02, 0.006, 56).applyMatrix4(at.diag), BRASS)
    // fix: a yoke that carries the two jaws
    const P = new THREE.Vector3()
    const w = (m, x, y, z) => P.set(x, y, z).applyMatrix4(m).toArray()
    const f = at.fix, yk = [[-0.54, 0, 0], [-0.54, 0, -0.2], [-0.36, 0, -0.3], [0.36, 0, -0.3], [0.54, 0, -0.2], [0.54, 0, 0]].map((v) => w(f, ...v))
    yield tag(tube(yk, 0.03, 10), DARK)
    for (const s of [-1, 1]) yield tag(rod(w(f, s * 0.6, 0, 0), w(f, s * 0.47, 0, 0), 0.062, 18), BRASS)
    // arms with clamps on the mast
    for (const [y, to] of [[Y[2] + 0.6, w(at.diag, 0, 0, -0.32)], [w(f, 0, 0, -0.3)[1], w(f, 0, 0, -0.3)], [3.46, [2.08, 3.36, 0.18]], [1.72, [2.2, 1.7, 0.2]]]) {
      yield tag(rod([mx, y, mz], to, 0.02), STEEL)
      yield shift(tag(band(0.03, 0.075, y - 0.05, y + 0.05, 0.012, 20), DARK, { cut: CUT }), mx, 0, mz)
    }
  }
  /** Jaw along +x: a cup that closes on the bead from one side, with its slide behind it. */
  const jaw = () => mergeGeometries([
    tag(lathe([[0.001, 0.142], [0.05, 0.136], [0.098, 0.1], [0.126, 0.1], [0.138, 0.112], [0.138, 0.2], [0.126, 0.212], [0.075, 0.212], [0.075, 0.27], [0.036, 0.27], [0.036, 0.6], [0.001, 0.6]], 32).rotateZ(-Math.PI / 2), STEEL),
    tag(band(0.13, 0.148, 0.14, 0.172, 0.006, 32).rotateZ(-Math.PI / 2), BRASS)]).scale(1.24, 1.24, 1.24)

  /** Builds one piece per step and hands the thread back whenever 12 ms have gone by. */
  async function join(gen) {
    const made = []
    let t = performance.now()
    for (const g of gen) { made.push(g.index ? g.toNonIndexed() : g); if (performance.now() - t > 12) { await pause(); t = performance.now() } }
    const out = mergeGeometries(made)
    made.forEach((g) => g.dispose())
    await pause()
    return out
  }
  return {
    deck: (i) => join(deck(i)), gear, post, blade, pawl, needle, jaw, gate, at,
    coils: () => join(coils()), detour: () => join(detour()), stand: () => join(stand()),
    diagRing: () => new THREE.TorusGeometry(0.259, 0.009, 6, 64).rotateX(Math.PI / 2).applyMatrix4(at.diag),
    seatRing: () => new THREE.RingGeometry(0.392, 0.432, 72).rotateX(-Math.PI / 2).translate(0, 0.052, 0),
    lamp: () => new THREE.SphereGeometry(0.115, 32, 12, 0, TAU, 0, Math.PI / 2).scale(1, 0.72, 1).translate(LAMP[0], 0.06, LAMP[1]),
    bead: () => tag(new THREE.SphereGeometry(BEAD, 40, 28), STEEL),
  }
}

/**
 * Atlas for the deck faces, 2048 x 2208: four quadrants (one per deck, 3.9 units wide) and four name strips.
 * Red: soft shadows of the fittings, thrown to the lower left. Green: scale lines. Blue: the engraved names.
 */
export async function drawAtlas(THREE, renderer) {
  const c = document.createElement('canvas')
  c.width = 2048; c.height = 2208
  const g = c.getContext('2d'), U = 1024 / 3.9, FAR = 6000
  g.fillStyle = '#f00'
  g.fillRect(0, 0, c.width, c.height)
  for (let i = 0; i < 4; i += 1) {
    const ox = ((i & 1) + 0.5) * 1024, oy = ((i >> 1) + 0.5) * 1024 - DECK_Z * U
    g.save()
    g.beginPath(); g.rect((i & 1) * 1024, (i >> 1) * 1024, 1024, 1024); g.clip()
    // canvas shadows are the one blur every browser has: the shape itself is drawn off the canvas
    const soft = (blur, h, a, path) => {
      g.shadowColor = `rgba(0,0,0,${a})`; g.shadowBlur = blur * U; g.shadowOffsetX = FAR - h * 0.7 * U; g.shadowOffsetY = h * 0.25 * U
      g.fillStyle = '#000'; g.beginPath(); path(); g.fill()
    }
    const dot = (x, z, r, h) => { const p = () => g.arc(ox + x * U - FAR, oy + z * U, r * U, 0, TAU); soft(0.05, 0.01, 0.75, p); soft(0.16, h, 0.62, p) }
    const line = (x0, z0, x1, z1, w, h) => soft(0.2, h, 0.72, () => { const l = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / l) * w, nz = ((x1 - x0) / l) * w; for (const [x, z] of [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]]) g.lineTo(ox + x * U - FAR, oy + z * U) })
    dot(0, 0, [0.5, 0.74, 0.53, 0.6][i], 0.08)
    for (const [d, x, z, n] of GEARS) if (d === i) dot(x, z, n * PITCH + 0.01, 0.12)
    for (const [d, x0, z0, x1, z1, w] of BRIDGES) if (d === i) line(x0, z0, x1, z1, w, 0.24)
    for (const [d, x, z, r] of SCREWS) if (d === i) dot(x, z, r + 0.005, 0.05)
    for (const [x, z] of POSTS) { dot(x, z, 0.09, 0.05); if (i) line(x, z, x - 0.7, z + 0.25, 0.035, 0) }
    if (i === 1) dot(...GAUGE, 0.3, 0.1)
    if (i === 2) { dot(...LAMP, 0.185, 0.08); dot(...PAWL, 0.1, 0.14) }
    if (i === 1 || i === 2) line(0.6, 0.02, 1.9, 0.18, 0.05, 0.12)
    g.shadowColor = 'transparent'
    // scale lines: a minute track at the rim and a hairline circle
    g.globalCompositeOperation = 'lighter'
    g.strokeStyle = '#0f0'
    const cy = ((i >> 1) + 0.5) * 1024
    for (let k = 0; k < 120; k += 1) {
      const a = (k / 120) * TAU, r0 = (k % 10 ? 1.7 : 1.655) * U, r1 = 1.755 * U
      g.lineWidth = k % 10 ? 1.6 : 3
      g.beginPath(); g.moveTo(ox + r0 * Math.cos(a), cy + r0 * Math.sin(a)); g.lineTo(ox + r1 * Math.cos(a), cy + r1 * Math.sin(a)); g.stroke()
    }
    g.lineWidth = 1.6
    g.beginPath(); g.arc(ox, cy, 1.76 * U, 0, TAU); g.stroke()
    g.restore()
    await pause()
  }
  g.fillStyle = '#f0f'
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  const font = '500 50px "JetBrains Mono", "JetBrains Mono Variable", ui-monospace, Consolas, monospace'
  try { await Promise.race([document.fonts?.load(font), new Promise((r) => setTimeout(r, 400))]) } catch { /* the fallback face is fine */ }
  g.font = font
  if ('letterSpacing' in g) g.letterSpacing = '9px'
  ;['ASK', 'SAFETY CHECK', 'RUN', 'ANSWER'].forEach((t, i) => g.fillText(t, ((i & 1) + 0.5) * 1024, 2048 + ((i >> 1) + 0.5) * 80 + 3))
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}
