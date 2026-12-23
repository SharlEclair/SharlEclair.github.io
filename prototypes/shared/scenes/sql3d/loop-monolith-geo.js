/**
 * Geometry of ?sql=loop-monolith. One unit is about 4.7 m; the slabs lie in xz, the shaft of light is the y axis.
 * Every vertex carries aTag: x = the slab it belongs to (its own slab never shadows it, -1 = none), y = what it is (see TAG).
 */
export const TOP = [15, 5, -5, -15] // top faces of ASK, SAFETY CHECK, RUN, ANSWER
export const HALF = 8.5, THICK = 1.8
export const HOLE = [3.4, 3.1, 2.8, 4.3] // the last one is the pool
export const PETALS = 8
export const TAG = { stone: 0, metal: 1, diagnose: 2, fix: 3, lamp: 4, ring: 5, figure: 6 }
export const COIL = { x: 16.1, z: -0.6, r: 4.1, w: 0.72 } // the external ramp: one full turn from RUN up to SAFETY CHECK
const FIG = 0.4 // height of a person

/** A point on the ramp, u = 0 at RUN .. 1 at SAFETY CHECK, at radius r. It starts and ends on the side facing the stack. */
export const coil = (u, r, out) => {
  const a = Math.PI - u * Math.PI * 2
  out[0] = COIL.x + r * Math.cos(a); out[1] = TOP[2] + (TOP[1] - TOP[2]) * Math.min(1, Math.max(0, (u - 0.04) / 0.92)); out[2] = COIL.z + r * Math.sin(a)
  return out
}
export const TOWERS = [0.33, 0.69].map((u) => { const [x, y, z] = coil(u, COIL.r + 1.75, []); return { u, x, y: y + 1.55, z } })

export function makeGeo(THREE) {
  const V = THREE.Vector3
  function builder() {
    const pos = [], nor = [], tag = []
    const a = new V(), b = new V(), c = new V(), n = new V()
    const tri = (p, q, r, lvl, kind) => {
      a.fromArray(p); b.fromArray(q); c.fromArray(r)
      n.copy(b).sub(a).cross(c.sub(a)).normalize()
      pos.push(...p, ...q, ...r)
      for (let i = 0; i < 3; i += 1) { nor.push(n.x, n.y, n.z); tag.push(lvl, kind) }
    }
    const quad = (p, q, r, s, lvl, kind) => { tri(p, q, r, lvl, kind); tri(p, r, s, lvl, kind) }
    /** Box from its centre and size, turned by `yaw` around its own centre. */
    const box = (x, y, z, w, h, d, lvl = -1, kind = 0, yaw = 0) => {
      const cs = Math.cos(yaw), sn = Math.sin(yaw)
      const P = (i, j, k) => { const u = (i * w) / 2, v = (k * d) / 2; return [x + u * cs + v * sn, y + (j * h) / 2, z - u * sn + v * cs] }
      quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), lvl, kind)
      quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), lvl, kind)
      quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), lvl, kind)
      quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), lvl, kind)
      quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), lvl, kind)
      quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), lvl, kind)
    }
    /** Any three geometry, moved by a matrix. */
    const add = (g, m, lvl = -1, kind = 0) => {
      const f = g.index ? g.toNonIndexed() : g
      if (m) f.applyMatrix4(m)
      const p = f.attributes.position.array, q = f.attributes.normal.array
      for (let i = 0; i < p.length; i += 1) { pos.push(p[i]); nor.push(q[i]) }
      for (let i = 0; i < p.length / 3; i += 1) tag.push(lvl, kind)
      f.dispose(); g.dispose()
    }
    const done = () => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
      g.setAttribute('aTag', new THREE.Float32BufferAttribute(tag, 2))
      return g
    }
    return { quad, box, add, done }
  }
  const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z)

  /** Two shallow steps climbing to the rim of an opening. */
  function rim(B, i) {
    const r = HOLE[i], y = TOP[i], n = 72
    for (const [r0, r1, y0, y1] of [[r + 0.8, r + 1.7, 0, 0.13], [r, r + 0.8, 0.13, 0.26]]) {
      for (let k = 0; k < n; k += 1) {
        const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2
        const P = (q, t, h) => [q * Math.cos(t), y + h, q * Math.sin(t)]
        B.quad(P(r0, a, y1), P(r0, b, y1), P(r1, b, y1), P(r1, a, y1), i, 0)
        B.quad(P(r1, a, y1), P(r1, b, y1), P(r1, b, y0), P(r1, a, y0), i, 0)
        if (r0 === r) B.quad(P(r, b, y1), P(r, a, y1), P(r, a, 0), P(r, b, 0), i, 0)
      }
    }
  }
  /** Posts and two rails from (x0, z0) to (x1, z1) standing on y. */
  function railing(B, x0, z0, x1, z1, y, lvl) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 0.85), yaw = -Math.atan2(z1 - z0, x1 - x0)
    for (let k = 0; k <= n; k += 1) B.box(x0 + ((x1 - x0) * k) / n, y + 0.24, z0 + ((z1 - z0) * k) / n, 0.045, 0.48, 0.045, lvl, TAG.metal)
    for (const h of [0.48, 0.26]) B.box((x0 + x1) / 2, y + h, (z0 + z1) / 2, len, 0.045, 0.045, lvl, TAG.metal, yaw)
  }
  /** A flight going down from (x, y, z) toward +z or +x. */
  function stairs(B, x, y, z, width, n, lvl, alongX = false) {
    const rise = 0.17, go = 0.25
    for (let k = 0; k < n; k += 1) {
      const d = (k + 0.5) * go, h = 1.1
      alongX ? B.box(x + d, y - k * rise - rise - h / 2, z, go, h, width, lvl) : B.box(x, y - k * rise - rise - h / 2, z + d, width, h, go, lvl)
    }
  }
  function person(B, x, y, z) {
    const g = new THREE.LatheGeometry([[0.001, 0], [0.072, 0], [0.066, 0.12], [0.085, 0.27], [0.07, 0.325], [0.026, 0.34], [0.044, 0.365], [0.04, 0.4], [0.001, 0.415]].map(([r, h]) => new THREE.Vector2(r, (h * FIG) / 0.4)), 7)
    g.computeVertexNormals()
    B.add(g, at(x, y, z), -1, TAG.figure)
  }

  function slab(i) {
    const B = builder(), b = 0.05
    const s = new THREE.Shape()
    s.moveTo(-HALF, -HALF); s.lineTo(HALF, -HALF); s.lineTo(HALF, HALF); s.lineTo(-HALF, HALF); s.closePath()
    s.holes.push(new THREE.Path().absarc(0, 0, HOLE[i], 0, Math.PI * 2, true))
    const g = new THREE.ExtrudeGeometry(s, { depth: THICK - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 48 })
    B.add(g, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, TOP[i] - THICK + b, 0), i)
    rim(B, i)
    const y = TOP[i], e = HALF - 0.22
    if (i) { B.box(-6.6, y + 0.5, -6.4, 1.9, 1.0, 1.2, i); B.box(-6.3, y + 0.36, -5.79, 0.42, 0.72, 0.05, i, TAG.metal) } // stair head with its door
    if (i === 0) { railing(B, -e, e, e, e, y, 0); railing(B, e, e, e, -e, y, 0); person(B, 1.9, y + 0.13, 4.35) }
    if (i === 1) { railing(B, -e, e, e, e, y, 1); railing(B, e, e, e, COIL.z + 1.1, y, 1); railing(B, e, COIL.z - 1.1, e, -e, y, 1) }
    if (i === 2) { railing(B, e, e, e, COIL.z + 1.1, y, 2); railing(B, e, COIL.z - 1.1, e, -e, y, 2); railing(B, -e, e, e, e, y, 2) }
    if (i === 3) {
      stairs(B, 4.6, y, HALF, 3.8, 72, 3)
      person(B, -2.6, y + 0.26, 4.05)
    }
    return B.done()
  }

  /** Bridges, the curved ramp with its parapets, and the two towers it rests on. */
  function detour() {
    const B = builder(), n = 96, p = [], q = []
    const t = 0.34, wall = 0.42, th = 0.1
    const ring = (k, r, h) => { coil(k / n, r, p); return [p[0], p[1] + h, p[2]] }
    const strip = (r0, h0, r1, h1, k0) => { for (let k = k0; k < n - k0; k += 1) B.quad(ring(k, r0, h0), ring(k, r1, h1), ring(k + 1, r1, h1), ring(k + 1, r0, h0), -1, 0) }
    const ri = COIL.r - COIL.w, ro = COIL.r + COIL.w
    strip(ro, 0, ri, 0, 3) // deck, parapets and underside; both ends run into the landings
    strip(ri - th, -t, ro + th, -t, 3)
    strip(ro + th, -t, ro + th, wall, 2); strip(ro + th, wall, ro, wall, 2); strip(ro, wall, ro, 0, 2)
    strip(ri, 0, ri, wall, 3); strip(ri, wall, ri - th, wall, 3); strip(ri - th, wall, ri - th, -t, 3)
    for (const y of [TOP[2], TOP[1]]) {
      const x0 = HALF - 0.02, x1 = COIL.x - COIL.r - 0.92, x2 = x1 + 1.84, away = y === TOP[2] ? -1 : 1 // the side the ramp does not take
      B.box((x0 + x1) / 2, y - t / 2, COIL.z, x1 - x0, t, 1.62) // bridge
      B.box(x1 + 0.92, y - 0.25, COIL.z, 1.84, 0.508, 1.8) // landing
      B.box((x0 + x1) / 2 + 0.05, y + wall / 2, COIL.z - away * 0.76, x1 - x0 + 0.1, wall, 0.1)
      B.box((x0 + x2) / 2, y + wall / 2, COIL.z + away * 0.76, x2 - x0, wall, 0.1)
      B.box(x2 - 0.05, y + wall / 2, COIL.z, 0.1, wall, 1.8)
    }
    TOWERS.forEach((T, i) => {
      const yaw = Math.PI - (Math.PI - T.u * Math.PI * 2), w = 1.25, base = T.y - 0.62, foot = -34
      B.box(T.x, (base + foot) / 2, T.z, w, base - foot, w, -1, 0, yaw)
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const du = (u * (w - 0.24)) / 2, dv = (v * (w - 0.24)) / 2
        B.box(T.x + du * Math.cos(yaw) + dv * Math.sin(yaw), T.y, T.z - du * Math.sin(yaw) + dv * Math.cos(yaw), 0.24, 1.26, 0.24, -1, 0, yaw)
      }
      B.box(T.x, T.y + 0.78, T.z, w + 0.16, 0.34, w + 0.16, -1, 0, yaw)
      B.box(T.x, T.y, T.z, 0.5, 1.24, 0.5, -1, i ? TAG.fix : TAG.diagnose, yaw)
    })
    return B.done()
  }

  /** One petal of the aperture, closed: hinge on the x = 0 line, tip at the shaft axis (x = -HOLE). */
  function petal() {
    const B = builder(), r = HOLE[2] - 0.05, half = (Math.PI / PETALS) * 0.985, th = 0.26
    const rows = 9, L = [], R = []
    for (let k = 0; k <= rows; k += 1) { // edges follow radii, the outer end follows the circle
      const q = r * (1 - k / rows) + 0.03
      L.push([q * Math.cos(half) - r, q * Math.sin(half)]); R.push([q * Math.cos(half) - r, -q * Math.sin(half)])
    }
    for (let k = 0; k < rows; k += 1) {
      const y = (j) => 0.42 * Math.sin((j / rows) * Math.PI * 0.55) // domed, so the open petals are cupped
      const a = [L[k][0], y(k), L[k][1]], b = [R[k][0], y(k), R[k][1]], c = [R[k + 1][0], y(k + 1), R[k + 1][1]], d = [L[k + 1][0], y(k + 1), L[k + 1][1]]
      const lo = (v) => [v[0], v[1] - th * (1 - (0.6 * -v[0]) / r), v[2]]
      B.quad(a, b, c, d, 2, 0)
      B.quad(lo(d), lo(c), lo(b), lo(a), 2, 0)
      B.quad(lo(a), a, d, lo(d), 2, 0)
      B.quad(b, lo(b), lo(c), c, 2, 0)
    }
    return B.done()
  }

  function lantern() {
    const B = builder(), I = new THREE.Matrix4()
    B.box(0, 0, 0, 0.36, 0.56, 0.36, -1, TAG.lamp)
    B.box(0, 0.36, 0, 0.56, 0.1, 0.56, -1, TAG.metal)
    B.box(0, 0.45, 0, 0.3, 0.1, 0.3, -1, TAG.metal)
    B.box(0, -0.34, 0, 0.56, 0.1, 0.56, -1, TAG.metal)
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) B.box(x * 0.24, 0, z * 0.24, 0.05, 0.64, 0.05, -1, TAG.metal)
    B.add(new THREE.TorusGeometry(0.12, 0.025, 5, 14), I.makeTranslation(0, 0.6, 0), -1, TAG.metal)
    return B.done()
  }
  function ring() {
    const B = builder()
    B.add(new THREE.TorusGeometry(1, 0.016, 6, 120), new THREE.Matrix4().makeRotationX(Math.PI / 2), -1, TAG.ring)
    return B.done()
  }
  return { slab, detour, petal, lantern, ring }
}

/** Level names as a mask, one row per slab: the page's mono face when it is loaded, else the system one. Spaced like an inscription. */
export async function letterTexture(THREE) {
  const W = 1024, row = 108, k = W / (HALF * 2), cv = document.createElement('canvas'), font = `500 ${Math.round(1.08 * k)}px "JetBrains Mono", "Cascadia Mono", Consolas, monospace`
  await Promise.race([document.fonts?.load?.(font, 'ASK').catch(() => {}), new Promise((r) => setTimeout(r, 600))])
  cv.width = W; cv.height = row * 4
  const g = cv.getContext('2d')
  g.fillStyle = '#000'; g.fillRect(0, 0, W, cv.height)
  g.fillStyle = '#fff'; g.font = font; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  ;['ASK', 'SAFETY CHECK', 'RUN', 'ANSWER'].forEach((word, r) => [...word].forEach((ch, i) => g.fillText(ch, (0.95 + i * 0.98) * k, r * row + row * 0.5 + 0.38 * k)))
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 4
  return t
}
