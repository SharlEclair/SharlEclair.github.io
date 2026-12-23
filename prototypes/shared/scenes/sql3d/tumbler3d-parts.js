/**
 * Geometry of the ?sql=tumbler-3d lock. Units: the plug radius is 1.
 * Axes: x is the lock axis (face at x = 0, lock runs to -x, key comes in from +x), y is up along the pins, z is toward the viewer.
 * The housing and the plug are cut on the plane z = 0; a collar and the front disc stay whole, so the face keeps its keyway.
 */
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const PIN_U = [1.4, 2.14, 2.88, 3.62, 4.36] // depth of each pin behind the face
const CUT = [0.02, -0.26, 0.1, -0.3, -0.08] // key edge height under each pin when the key is right
export const STUCK = 3
const SHORT = 0.3 // how much too shallow the stuck cut starts
const TOP = 0.3 // uncut blade edge
const BOTTOM = -0.72
const BLADE = 4.84
const HALF_T = 0.13 // half thickness of the blade
const NECK = 0.2 // blade length that shows in front of the face, up to the shoulder
export const SHEAR = 1
export const REST = -0.46 // pin tip height with no key under it
export const PIN_R = 0.2
const CONE = 0.13
export const DRIVER = 0.62
export const SPRING_TOP = 2.86
const BACK = -4.96
const BORE = 1.02
export const PIN_LEN = CUT.map((c) => SHEAR - c)

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return b + (a - b) * h - k * h * (1 - h) }

/** The heat front runs from the deep side of the stuck cut to its near side; scan 0..1. */
export const SCAN_FROM = PIN_U[STUCK] + 0.62
export const SCAN_TO = PIN_U[STUCK] - 0.62
export const scanU = (scan) => SCAN_FROM + (SCAN_TO - SCAN_FROM) * scan

/** Height of the key edge at depth u behind the shoulder. scan 0 = the wrong cut, 1 = re-formed. */
export function edgeY(u, scan) {
  if (u > BLADE || u < 0) return u < 0 ? TOP : -0.3
  let h = TOP
  for (let i = 0; i < PIN_U.length; i += 1) {
    const healed = i === STUCK ? smooth(-0.1, 0.12, u - scanU(scan)) : 1
    const c = CUT[i] + (i === STUCK ? SHORT * (1 - healed) : 0)
    h = smin(h, c + Math.max(0, Math.abs(u - PIN_U[i]) - 0.1) * 1.15, 0.05)
  }
  return Math.min(h, -0.3 + (BLADE - u) * 1.15)
}

/** Height of a pin tip standing on the key, for a key pulled out by `slide`. */
export function pinY(i, slide, scan) {
  let y = REST
  for (let k = -6; k <= 6; k += 1) {
    const d = (k / 6) * PIN_R
    const u = PIN_U[i] + slide + d
    if (u < 0 || u > BLADE) continue
    y = Math.max(y, edgeY(u, scan) - Math.max(0, (Math.abs(d) - 0.07) / (PIN_R - 0.07)) * CONE)
  }
  return y
}

const pause = () => new Promise((r) => setTimeout(r))

export function makeParts(THREE) {
  const V2 = THREE.Vector2

  // ---------------------------------------------------------------- helpers
  const GRAIN = [0.32, 1.1] // texture repeats per unit along and across the machining marks
  /** Box projected uv with the grain (u) along x. */
  function mapUv(g) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
    for (let i = 0; i < p.count; i += 1) {
      const up = Math.abs(n.getY(i)) > Math.abs(n.getZ(i))
      uv.setXY(i, p.getX(i) * GRAIN[0], (up ? p.getZ(i) : p.getY(i)) * GRAIN[1])
    }
    return g
  }
  /** Leans the normals of flat faces outward by k per unit from (cx, cy): real faces are never optically flat, and the lean draws a gradient. */
  function dome(g, k, cx, cy) {
    const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3()
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i), y = p.getY(i)
      if (Math.abs(n.getZ(i)) > 0.97) v.set(k[0] * (x - cx), k[1] * (y - cy), n.getZ(i))
      else if (n.getX(i) > 0.97) v.set(1, 0.09 * y, 0.09 * p.getZ(i))
      else continue
      v.normalize()
      n.setXYZ(i, v.x, v.y, v.z)
    }
    return g
  }
  /** Vertex colour multiplies the metal's reflectance, which is all the ambient occlusion a mirror needs. */
  function shade(g, fn) {
    const p = g.attributes.position, c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i += 1) c.fill(fn ? fn(p.getX(i), p.getY(i), p.getZ(i)) : 1, i * 3, i * 3 + 3)
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    return g
  }
  const flat = (g) => (g.index ? g.toNonIndexed() : g)
  const crease = (g, a = 0.6) => toCreasedNormals(flat(g), a)
  const extrude = (shape, depth, bevel, curveSegments = 24) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments })
    return g.translate(0, 0, bevel)
  }
  /** Builds one piece per task, then joins them, so no single task is long. */
  async function join(makers) {
    const made = []
    for (const f of makers) { made.push(mapUv(f())); await pause() }
    return mergeGeometries(made)
  }
  /** Shape drawn as (-z, y), extruded from x0 to x1. */
  const alongX = (shape, x0, x1, bevel, seg) => extrude(shape, x1 - x0, bevel, seg).rotateY(Math.PI / 2).translate(x0, 0, 0)
  /** Shape drawn as (x, -z), extruded from y0 to y1. */
  const alongY = (shape, y0, y1, bevel, seg) => extrude(shape, y1 - y0, bevel, seg).rotateX(-Math.PI / 2).translate(0, y0, 0)
  /** Turned part: marks run around it, spaced by the length of the profile. */
  function lathe(pts, seg = 28) {
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new V2(r, y)), seg), uv = g.attributes.uv, n = pts.length
    let d = 0
    const along = pts.map(([r, y], j) => (d += j ? Math.hypot(r - pts[j - 1][0], y - pts[j - 1][1]) : 0))
    for (let i = 0; i < uv.count; i += 1) uv.setY(i, along[i % n] * GRAIN[1])
    return crease(g, 0.5)
  }

  /** A bar cut on z = 0 with one half round, chamfered channel per pin. */
  function channelBar(x0, x1, depth, r) {
    const s = new THREE.Shape(), ch = 0.035
    s.moveTo(x0, 0)
    for (const u of [...PIN_U].reverse()) {
      s.lineTo(-u - r - ch, 0)
      s.lineTo(-u - r, ch)
      s.absarc(-u, ch, r, Math.PI, 0, true)
      s.lineTo(-u + r + ch, 0)
    }
    s.lineTo(x1, 0)
    s.lineTo(x1, depth)
    s.lineTo(x0, depth)
    s.closePath()
    return s
  }
  function keyway(s) {
    const w = 0.175, y0 = -0.8, y1 = 0.42, r = 0.07
    const h = new THREE.Path()
    h.moveTo(w, y0 + r)
    h.lineTo(w, -0.4); h.lineTo(w - 0.05, -0.34); h.lineTo(w - 0.05, -0.16); h.lineTo(w, -0.1)
    h.lineTo(w, y1 - r); h.quadraticCurveTo(w, y1, w - r, y1); h.lineTo(-w + r, y1); h.quadraticCurveTo(-w, y1, -w, y1 - r)
    h.lineTo(-w, y0 + r); h.quadraticCurveTo(-w, y0, -w + r, y0); h.lineTo(w - r, y0); h.quadraticCurveTo(w, y0, w, y0 + r)
    s.holes.push(h)
    return s
  }

  /** The deep end of the lock falls out of the light. */
  const fade = (x) => 0.3 + 0.7 * smooth(BACK - 0.1, -3.7, x)

  // ---------------------------------------------------------------- housing
  async function housing() {
    const R = 1.62, w = 0.66, yt = 3.22, rc = 0.24
    const a0 = Math.acos(w / R)
    const collar = new THREE.Shape()
    collar.moveTo(w, R * Math.sin(a0))
    collar.lineTo(w, yt - rc)
    collar.absarc(w - rc, yt - rc, rc, 0, Math.PI / 2, false)
    collar.absarc(-w + rc, yt - rc, rc, Math.PI / 2, Math.PI, false)
    collar.lineTo(-w, R * Math.sin(a0))
    collar.absarc(0, 0, R, Math.PI - a0, Math.PI * 2 + a0, false)
    const bore = new THREE.Path()
    bore.absarc(0, 0, BORE, 0, Math.PI * 2, true)
    collar.holes.push(bore)

    const Rc = 1.5, lip = 1.06, z1 = Math.sqrt(Rc * Rc - lip * lip)
    const cradle = new THREE.Shape()
    cradle.moveTo(0, -Rc)
    cradle.absarc(0, 0, Rc, -Math.PI / 2, Math.asin(lip / Rc), false)
    cradle.lineTo(z1, lip)
    cradle.lineTo(0, lip)
    cradle.lineTo(0, BORE)
    cradle.absarc(0, 0, BORE, Math.PI / 2, -Math.PI / 2 + 0.05, true)
    cradle.lineTo(0, -BORE - 0.05)
    cradle.closePath()

    const block = channelBar(BACK, -0.38, 0.56, 0.225)
    const g = await join([
      () => crease(alongX(collar, -0.42, 0, 0.05, 32)),
      () => crease(alongX(cradle, BACK, -0.4, 0.03, 32)),
      () => crease(alongY(block, lip, 3.1, 0.035, 12)),
    ])
    dome(g, [0.05, 0.13], -2.6, 1.4)
    return shade(g, (x, y, z) => fade(x) * occlusion(x, y, z))
    function occlusion(x, y, z) {
      if (x > -0.38) return Math.hypot(y, z) < BORE + 0.02 && x < -0.06 ? 0.15 : 1
      const inBore = Math.hypot(y, z) < BORE + 0.01
      if (inBore) return 0.5 * smooth(-1.1, 0.1, z) + 0.1
      const inChannel = z < -0.02 && z > -0.3 && y >= lip && PIN_U.some((u) => Math.abs(x + u) < 0.23)
      return inChannel ? 0.45 - 0.35 * smooth(-0.03, -0.2, z) : 1
    }
  }

  // ---------------------------------------------------------------- plug (rotates)
  async function plug() {
    const r = 0.985, land = 0.26
    const s = new THREE.Shape()
    s.moveTo(0, -r)
    s.absarc(0, 0, r, -Math.PI / 2, Math.acos(land / r), false)
    s.lineTo(land, 0.4)
    s.lineTo(0.15, 0.4)
    s.lineTo(0.15, -0.77)
    s.lineTo(0.03, -0.77)
    s.lineTo(0, -0.8)
    s.closePath()
    const disc = (rad) => { const d = new THREE.Shape(); d.absarc(0, 0, rad, 0, Math.PI * 2, false); return keyway(d) }
    const tail = lathe([[0.001, 0], [0.62, 0], [0.62, -0.2], [0.58, -0.24], [0.3, -0.24], [0.3, -0.42], [0.26, -0.46], [0.001, -0.46]].reverse())
    const g = await join([
      () => crease(alongX(s, BACK + 0.02, -0.42, 0.02, 32)),
      () => crease(alongY(channelBar(BACK + 0.02, -0.44, land, 0.215), 0.4, 0.982, 0.02, 12)),
      () => crease(alongX(disc(r), -0.44, 0.04, 0.01, 40)),
      () => crease(alongX(disc(1.2), 0.012, 0.13, 0.04, 56)),
      () => tail.rotateZ(-Math.PI / 2).translate(BACK, 0, 0),
    ])
    dome(g, [0.05, 0.16], -2.6, 0.2)
    return shade(g, (x, y, z) => fade(x) * occlusion(x, y, z))
    function occlusion(x, y, z) {
      const slot = Math.abs(z) < 0.2 && y < 0.43 && y > -0.81
      if (x > -0.41) return slot && x < 0.1 ? 0.2 : 1
      if (z < -0.12 && slot) return 0.12
      return z < -0.02 && z > -0.25 && y > 0.39 && PIN_U.some((u) => Math.abs(x + u) < 0.22) ? 0.25 : 1
    }
  }

  // ---------------------------------------------------------------- pins, springs, caps
  const keyPin = (i) => {
    const L = PIN_LEN[i], b = 0.022, r = PIN_R
    const pts = [[0.001, 0], [0.07, 0], [r - 0.012, CONE - 0.01], [r, CONE + 0.02], [r, L - 0.2], [r - 0.028, L - 0.17], [r - 0.028, L - 0.135], [r, L - 0.105], [r, L - b], [r - b, L], [0.001, L]]
    return shade(lathe(pts))
  }
  const driver = () => {
    const r = PIN_R, L = DRIVER, b = 0.022, w = r - 0.045
    return shade(lathe([[0.001, 0], [r - b, 0], [r, b], [r, 0.13], [w, 0.18], [w, L - 0.18], [r, L - 0.13], [r, L - b], [r - b, L], [0.001, L]]))
  }
  const cap = () => {
    const y = SPRING_TOP, r = 0.218
    return shade(lathe([[0.001, y], [r - 0.02, y], [r, y + 0.02], [r, y + 0.3], [r - 0.035, y + 0.335], [0.1, y + 0.335], [0.085, y + 0.32], [0.085, y + 0.2], [0.001, y + 0.2]]),
      (x, yy, z) => (Math.hypot(x, z) < 0.09 && yy < y + 0.31 && yy > y + 0.1 ? 0.15 : 1))
  }
  const screw = () => {
    const r = 0.14
    return shade(lathe([[0.001, -0.02], [0.062, -0.02], [0.062, 0.05], [0.074, 0.062], [r - 0.025, 0.062], [r, 0.04], [r, -0.03]].reverse(), 24).rotateX(Math.PI / 2),
      (x, y, z) => (Math.hypot(x, y) < 0.065 ? 0.12 : 0.8))
  }
  /** Position holds the wire offset only; aT is the height of the coil centre 0..1, so a squeezed spring keeps round wire. */
  function spring() {
    const TURNS = 7.5, N = 132, M = 7, R = 0.148, w = 0.027
    const pos = [], nor = [], aT = [], idx = []
    const pitch = (t) => t + 0.055 * Math.sin(t * Math.PI * 2) * -1
    for (let i = 0; i <= N; i += 1) {
      const t = i / N, a = t * TURNS * Math.PI * 2
      for (let j = 0; j < M; j += 1) {
        const b = (j / M) * Math.PI * 2, rr = R + w * Math.cos(b)
        pos.push(rr * Math.cos(a), w * Math.sin(b), rr * Math.sin(a))
        nor.push(Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a))
        aT.push(pitch(t))
        if (i < N) {
          const p = i * M + j, q = i * M + ((j + 1) % M)
          idx.push(p, q, p + M, q, q + M, p + M)
        }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1))
    g.setIndex(idx)
    return g
  }

  // ---------------------------------------------------------------- key
  /**
   * The blade is a loft with fixed topology: columns along u, a warded cross section in each. Healing rewrites only the
   * columns around the stuck cut. aEdge is the distance below the edge, which the heat shader needs.
   */
  function makeKey() {
    const NU = 300, T = HALF_T
    // one side from the bottom to the edge: [y, z, top]; top = 1 rides on the cut edge
    const side = [[BOTTOM, T - 0.04, 0], [BOTTOM + 0.05, T, 0], [-0.43, T, 0], [-0.39, T - 0.055, 0], [-0.24, T - 0.055, 0], [-0.2, T, 0], [-0.035, T, 1], [0, T - 0.035, 1]]
    const ring = [...side.map(([y, z, t]) => [y, z, t]), ...side.map(([y, z, t]) => [y, -z, t]).reverse()]
    const S = ring.length, verts = NU * S * 2
    const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), edge = new Float32Array(verts)
    const idx = []
    const uAt = (i) => -NECK + (i / (NU - 1)) * (BLADE + NECK)
    const colAt = (u) => ((u + NECK) / (BLADE + NECK)) * (NU - 1)
    const point = (k, u, h, out) => {
      const [y, z, top] = ring[k]
      const taper = Math.sqrt(clamp((BLADE - u) / 0.16))
      const bottom = BOTTOM + 0.24 * (1 - smooth(BLADE + 0.05, BLADE - 0.32, u))
      const yy = top ? h + y : Math.min(Math.max(y, bottom), h - 0.036)
      return out.set(-u, yy, z * taper)
    }
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3()
    function write(i, scan) {
      const u = uAt(i), h = edgeY(Math.min(u, BLADE - 0.001), scan), e = 0.012
      const h0 = edgeY(u - e, scan), h1 = edgeY(Math.min(BLADE - 0.001, u + e), scan)
      for (let k = 0; k < S; k += 1) {
        const k2 = (k + 1) % S, at = (i * S + k) * 2
        point(k, u, h, a); point(k2, u, h, b)
        point(k, u - e, h0, c); point(k, u + e, h1, d)
        d.sub(c)
        const n = c.copy(b).sub(a).cross(d).normalize()
        if (n.lengthSq() < 0.5) n.set(0, 0, k < S / 2 ? 1 : -1)
        if (Math.abs(n.z) > 0.985) n.set(n.x + (2.2 - u) * 0.055, n.y + (a.y + 0.2) * 0.2, n.z).normalize()
        for (let v = 0; v < 2; v += 1) {
          const q = v ? b : a, j = at + v
          pos[j * 3] = q.x; pos[j * 3 + 1] = q.y; pos[j * 3 + 2] = q.z
          nor[j * 3] = n.x; nor[j * 3 + 1] = n.y; nor[j * 3 + 2] = n.z
          uv[j * 2] = u * GRAIN[0]; uv[j * 2 + 1] = (q.y + q.z) * GRAIN[1]
          edge[j] = h - q.y
        }
      }
    }
    for (let i = 0; i < NU; i += 1) {
      write(i, 0)
      if (i < NU - 1) for (let k = 0; k < S; k += 1) {
        const p = (i * S + k) * 2, q = p + S * 2
        idx.push(p, p + 1, q, p + 1, q + 1, q)
      }
    }
    const blade = new THREE.BufferGeometry()
    const attr = (arr, n) => { const at = new THREE.BufferAttribute(arr, n); at.setUsage(THREE.DynamicDrawUsage); return at }
    blade.setAttribute('position', attr(pos, 3))
    blade.setAttribute('normal', attr(nor, 3))
    blade.setAttribute('uv', attr(uv, 2))
    blade.setAttribute('aEdge', attr(edge, 1))
    blade.setIndex(idx)

    const i0 = Math.floor(colAt(SCAN_TO - 0.2)), i1 = Math.ceil(colAt(SCAN_FROM + 0.2))
    let last = 0
    function heal(scan) {
      if (scan === last) return
      last = scan
      for (let i = i0; i <= i1; i += 1) write(i, scan)
      const from = i0 * S * 2, count = (i1 - i0 + 1) * S * 2
      for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2], ['aEdge', 1]]) {
        const at = blade.attributes[name]
        at.clearUpdateRanges()
        at.addUpdateRange(from * n, count * n)
        at.needsUpdate = true
      }
    }

    // bow: a disc with an off centre hole, a waist into the blade and a raised rim on both faces
    const cx = 1.62, R = 1.1
    const s = new THREE.Shape()
    const join = Math.PI - 0.46
    s.moveTo(0, -0.86)
    s.lineTo(0.3, -0.86)
    s.quadraticCurveTo(0.5, -0.84, cx + R * Math.cos(join), -R * Math.sin(join) - 0.1)
    s.absarc(cx, -0.1, R, Math.PI + 0.46, Math.PI * 3 - 0.46, false)
    s.quadraticCurveTo(0.5, 0.56, 0.3, 0.56)
    s.lineTo(0, 0.56)
    s.closePath()
    const hole = (r, x) => { const h = new THREE.Path(); h.absarc(x, -0.1, r, 0, Math.PI * 2, true); return h }
    s.holes.push(hole(0.31, cx + 0.46))
    const body = extrude(s, 0.27, 0.045, 48).translate(0, 0, -0.135)
    const ringShape = (r1, r0, x) => { const q = new THREE.Shape(); q.absarc(x, -0.1, r1, 0, Math.PI * 2, false); q.holes.push(hole(r0, x)); return q }
    const rim = extrude(ringShape(R - 0.08, R - 0.21, cx), 0.36, 0.035, 56).translate(0, 0, -0.18)
    const eye = extrude(ringShape(0.43, 0.31, cx + 0.46), 0.36, 0.035, 40).translate(0, 0, -0.18)
    const bow = mergeGeometries([crease(body), crease(rim), crease(eye)])
    bow.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(bow.attributes.position.count).fill(9), 1))
    dome(bow, [0.13, 0.13], cx, -0.1)
    bow.translate(NECK - 0.02, 0, 0)
    return { blade, bow, heal }
  }

  return { housing, plug, keyPin, driver, cap, screw, spring, makeKey }
}
