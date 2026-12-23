/** Card body and rank layout of ?fraud=counterfeit. Units: one card is 1.586 wide and 1 high. */
export const W = 1.586, H = 1, T = 0.062
export const PITCH = 0.3 // card to card along a rank
export const R0 = 11.5 // radius of the outer rank; the ranks are concentric, centred on (R0, 0, 0)
export const RANKS = 6
export const RANK_GAP = 1.98

/** Rounded card with a small polished bevel. The slot card stands at the origin, facing +z. */
export function cardGeometry(THREE, corner, bevel = 0.015, radius = 0.07) {
  const ring = []
  for (let q = 0; q < 4; q += 1) {
    const sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1
    for (let i = 0; i <= corner; i += 1) {
      const a = ((q + i / corner) * Math.PI) / 2
      ring.push([sx * (W / 2 - radius), sy * (H / 2 - radius), Math.cos(a), Math.sin(a)])
    }
  }
  const n = ring.length, pos = [], nor = [], idx = []
  const loop = (inset, z, nz) => {
    for (const [cx, cy, c, s] of ring) {
      pos.push(cx + c * (radius - inset), cy + s * (radius - inset), z)
      nor.push(nz ? 0 : c, nz ? 0 : s, nz)
    }
  }
  const h = T / 2
  loop(bevel, h, 1); loop(0, h - bevel, 0); loop(0, -h + bevel, 0); loop(bevel, -h, -1)
  for (let l = 0; l < 3; l += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = l * n + i, b = l * n + ((i + 1) % n)
      idx.push(a, a + n, b, b, a + n, b + n)
    }
  }
  pos.push(0, 0, h, 0, 0, -h)
  nor.push(0, 0, 1, 0, 0, -1)
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n
    idx.push(4 * n, i, j, 4 * n + 1, 3 * n + j, 3 * n + i)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** aI = radius, angle, distance from the slot in cards (rank 0 is signed by the angle in the shader), rank. Distance 0 is the slot: the shader draws it only as a reflection. */
export function ranksGeometry(THREE, from, eye, ranks = RANKS) {
  const list = []
  for (let k = 0; k < ranks; k += 1) {
    const r = R0 - k * RANK_GAP, step = PITCH / r
    const lo = Math.ceil(from[0] / step), hi = Math.floor(from[1] / step)
    for (let i = lo; i <= hi; i += 1) {
      const a = i * step, x = R0 - r * Math.cos(a), z = -r * Math.sin(a)
      list.push([r, a, k === 0 ? Math.abs(i) : Math.abs(a) * r / PITCH + k * 5, k, (x - eye[0]) ** 2 + (z - eye[1]) ** 2])
    }
  }
  list.sort((a, b) => a[4] - b[4]) // front to back, so depth testing does the culling
  const g = new THREE.InstancedBufferGeometry(), base = cardGeometry(THREE, 4)
  g.setIndex(base.index)
  g.setAttribute('position', base.attributes.position)
  g.setAttribute('normal', base.attributes.normal)
  g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => l.slice(0, 4))), 4))
  g.instanceCount = list.length
  return g
}
