/** Studio, metals and glow shaders of ?sql=tumbler-3d. The metals live off the softboxes painted into an equirect map. */

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const pause = () => new Promise((r) => setTimeout(r))

// Softboxes: [longitude, latitude, half width, half height, edge softness (degrees), r, g, b]. Longitude 0 is the viewer (+z), 90 is +x.
const STUDIO = {
  dark: {
    base: [0.006, 0.007, 0.01],
    boxes: [
      [168, 38, 34, 9, 7, 9.5, 5.2, 2.3], // warm strip behind and above: the rim
      [96, 24, 7, 34, 6, 3.2, 2.3, 1.45], // tall warm strip on the face side
      [-38, 52, 30, 7, 9, 1.0, 1.35, 1.9], // cool overhead bank
      [28, 8, 3.5, 30, 5, 0.75, 0.95, 1.3], // thin cool strip that draws lines on the cylinders
      [-80, 6, 12, 26, 12, 0.3, 0.42, 0.62],
      [-42, -10, 16, 16, 20, 0.95, 0.78, 0.62], // large dim card that the cut faces and the key look into
      [20, -48, 60, 10, 16, 0.24, 0.15, 0.09], // warm bounce from the table
    ],
  },
  light: {
    base: [0.34, 0.34, 0.33],
    boxes: [
      [-30, 58, 52, 18, 12, 3.6, 3.6, 3.5],
      [100, 26, 16, 36, 10, 3.0, 2.9, 2.7],
      [165, 30, 40, 14, 10, 2.6, 2.4, 2.1],
      [20, 4, 5, 34, 6, 1.7, 1.7, 1.7],
      [-70, 0, 14, 40, 10, 0.02, 0.02, 0.02],
      [20, -60, 180, 22, 14, 0.75, 0.72, 0.64],
    ],
  },
}

export function makeStudio(THREE, name) {
  const { base, boxes } = STUDIO[name]
  const W = 256, H = 128, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat, one = half(1)
  // each softbox is separable, so its two profiles are worked out once
  const cols = boxes.map(([bx, , bw, , s]) => Float32Array.from({ length: W }, (_, x) => {
    const lon = 90 - (((x + 0.5) / W) * 360 - 180) // three maps u to atan(z, x)
    return 1 - smooth(bw - s, bw + s, Math.abs(((lon - bx + 540) % 360) - 180))
  }))
  const rows = boxes.map(([, by, , bh, s]) => Float32Array.from({ length: H }, (_, y) => 1 - smooth(bh - s, bh + s, Math.abs(((y + 0.5) / H - 0.5) * 180 - by))))
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let [r, g, b] = base
      for (let i = 0; i < boxes.length; i += 1) {
        const k = cols[i][x] * rows[i][y]
        if (k > 0) { r += boxes[i][5] * k; g += boxes[i][6] * k; b += boxes[i][7] * k }
      }
      const o = (y * W + x) * 4
      data[o] = half(r); data[o + 1] = half(g); data[o + 2] = half(b); data[o + 3] = one
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** Fine machining marks along u (normal map) and the uneven polish that goes with them (roughness in g). */
export async function makeMarks(THREE) {
  const S = 512
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const rows = new Float32Array(S).map(() => rnd() * 0.6)
  const h = new Float32Array(S * S)
  for (let y = 0; y < S; y += 1) {
    const ph = rnd() * 6.28, k = 1 + Math.floor(rnd() * 4), a = rnd() * 0.5
    for (let x = 0; x < S; x += 1) h[y * S + x] = rows[y] * (1 + a * Math.sin((x / S) * Math.PI * 2 * k + ph))
  }
  for (let i = 0; i < 90; i += 1) { // stray scratches, mostly with the grain
    let x = rnd() * S, y = rnd() * S
    const dy = (rnd() - 0.5) * 0.16, n = 40 + rnd() * 160, d = 0.4 + rnd() * 0.8
    for (let j = 0; j < n; j += 1) { x += 1; y += dy; h[(((y | 0) + S) % S) * S + ((x | 0) % S)] -= d * Math.sin((j / n) * Math.PI) }
  }
  await pause()
  const G = 9, lat = new Float32Array(G * G).map(rnd)
  const blotch = (u, v) => {
    const x = u * G, y = v * G, x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(0, 1, x - x0), fy = smooth(0, 1, y - y0)
    const at = (a, b) => lat[(b % G) * G + (a % G)]
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
  }
  const n8 = new Uint8Array(S * S * 4), r8 = new Uint8Array(S * S * 4)
  for (let y = 0; y < S; y += 1) {
    if (y === S / 2) await pause()
    for (let x = 0; x < S; x += 1) {
      const i = y * S + x, o = i * 4
      const dy = h[((y + 1) % S) * S + x] - h[i], l = 1 / Math.hypot(dy, 1)
      n8[o] = 128; n8[o + 1] = 128 - dy * l * 127; n8[o + 2] = 128 + l * 127; n8[o + 3] = 255
      r8[o + 1] = clamp(0.62 + 0.3 * blotch(x / S, y / S) + 0.14 * (h[i] - 0.3), 0, 1) * 255
      r8[o + 2] = 255; r8[o + 3] = 255
    }
  }
  const make = (d) => {
    const t = new THREE.DataTexture(d, S, S)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  return { normal: make(n8), rough: make(r8) }
}

const METALS = {
  dark: {
    body: [0x585c64, 0.5], plug: [0x8f8b85, 0.44], key: [0xe9ad5c, 0.33], pin: [0xe39b58, 0.3], steel: [0xb9c0c9, 0.3], spring: [0xa7adb5, 0.3], cap: [0x8f6a38, 0.5],
  },
  light: {
    body: [0x595a5c, 0.48], plug: [0x96928b, 0.42], key: [0xc7a062, 0.34], pin: [0xbd8258, 0.32], steel: [0x9fa3a8, 0.3], spring: [0x7f8388, 0.32], cap: [0xb8935a, 0.42],
  },
}

export function makeMetals(THREE, marks) {
  const std = (o) => new THREE.MeshStandardMaterial({ metalness: 1, ...o })
  const marked = (n) => ({ normalMap: marks.normal, normalScale: new THREE.Vector2(n, n), roughnessMap: marks.rough, vertexColors: true })
  const heat = { uScan: { value: 0 }, uHeat: { value: 0 } }
  const m = {
    body: std(marked(0.14)),
    plug: std(marked(0.2)),
    key: std({ ...marked(0.14), vertexColors: false }),
    pin: std({ ...marked(0.16) }),
    steel: std({ ...marked(0.16) }),
    cap: std({ ...marked(0.2) }),
    spring: std({}),
  }
  // Faces that look down the lock axis (and the bow of the key) carry turned rings, found per pixel from the object position.
  const turned = (s, head, value) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRing;${head}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRing = ${value};`)
    s.fragmentShader = s.fragmentShader.replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>
      varying vec3 vRing;
      vec2 markUv() { return vRing.z > 0.9 ? vec2(abs(atan(vRing.y, vRing.x)) * 0.32, length(vRing.xy) * 2.6) : vNormalMapUv; }
      #define vNormalMapUv markUv()
      #define vRoughnessMapUv markUv()`)
  }
  const spill = { uSpill: { value: new THREE.Color(0, 0, 0) } }
  m.body.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, spill)
    turned(s, 'varying vec3 vAt;', 'vec3(position.zy, abs(normal.x)); vAt = position')
    // light from the open keyway on the bore under the plug
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform vec3 uSpill;')
      .replace('#include <emissivemap_fragment>', `
        float inBore = step(length(vAt.yz), 1.035) * step(vAt.x, -0.42) * smoothstep(0.2, -0.75, vAt.y);
        totalEmissiveRadiance += uSpill * inBore * exp((vAt.x + 0.42) * 0.5) * (0.35 + 0.65 * smoothstep(-0.9, 0.0, vAt.z));`)
  }
  m.plug.onBeforeCompile = (s) => turned(s, '', 'vec3(position.zy, abs(normal.x))')
  m.key.onBeforeCompile = (s) => {
    turned(s, '', 'vec3(position.x - 1.8, position.y + 0.1, aEdge > 8.0 ? abs(normal.z) : 0.0)')
    Object.assign(s.uniforms, heat)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying vec2 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = vec2(-position.x, aEdge);')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uScan; uniform float uHeat; varying vec2 vCut;')
      .replace('#include <emissivemap_fragment>', `
        float du = vCut.x - uScan;
        float front = exp(-du * du * 700.0) * exp(-vCut.y * 8.0);
        float after = step(0.0, du) * exp(-du * 3.4) * exp(-vCut.y * 7.0);
        float lip = exp(-du * du * 10.0) * exp(-vCut.y * 34.0);
        totalEmissiveRadiance += uHeat * (front * vec3(7.0, 2.7, 0.7) + lip * vec3(2.6, 0.75, 0.1) + after * vec3(0.9, 0.14, 0.012));`)
  }
  m.spring.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aT; attribute float aLen;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += aT * aLen;')
  }
  function setTheme(name) {
    for (const [k, [c, r]] of Object.entries(METALS[name])) { m[k].color.set(c); m[k].roughness = r }
  }
  return { ...m, heat, spill: spill.uSpill, setTheme, all: Object.values(m) }
}

/** Unlit additive glow. `body` is GLSL that sets `float a` from vUv (0..1). */
export function glowMaterial(THREE, body, extra = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uAmp: { value: 0 }, uK: { value: 0 }, ...extra },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uAmp; uniform float uK;
      void main() { float a = 0.0; ${body} gl_FragColor = vec4(uColor * a * uAmp, 0.0); }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
  })
}
