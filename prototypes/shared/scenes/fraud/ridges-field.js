/**
 * Ridge field for ridges.js. One world unit = one ridge period. The print is 48 x 60 units, x right, print y = -z.
 * print.webp holds cos(phase) in R and the pressure of the finger in G (made once by iterating oriented band-pass filters over noise,
 * the usual synthetic fingerprint method, so ridges split and end the way real ones do). Here it becomes relief on the GPU:
 * height, normal and the shadow of a fixed sun, all in one half-float texture, plus a small patch round the fault before it settles.
 */
export const MAP = [48, 60]
export const SEAM = { x: 7.9, y: -5.1, tx: 0.5938, ty: 0.8046, half: 3.5 } // centre, ridge direction there (the fault runs across it)
export const PATCH = 14
export const SUN = [-0.62, 0.345, -0.70] // to the light, world space (not normalised)

// the whole print lies on a low swell, like the pad of a finger
export const swell = (x, y) => { const k = Math.max(0, 1 - (x / 23) ** 2 - (y / 30) ** 2); return 3 * k * k }

export const SEAM_GLSL = /* glsl */ `
float swell(vec2 p) { vec2 q = p / vec2(23.0, 30.0); float k = max(0.0, 1.0 - dot(q, q)); return 3.0 * k * k; }
vec2 swellSlope(vec2 p) { vec2 q = p / vec2(23.0, 30.0); float k = max(0.0, 1.0 - dot(q, q)); return -12.0 * k * p / vec2(529.0, 900.0); }
const vec2 S0 = vec2(${SEAM.x.toFixed(3)}, ${SEAM.y.toFixed(3)}), ST = vec2(${SEAM.tx}, ${SEAM.ty}), SN = vec2(${SEAM.ty}, -${SEAM.tx});
// print space -> (along the fault, across it)
vec2 seamUV(vec2 p) { vec2 q = p - S0; float u = dot(q, SN); return vec2(u, dot(q, ST) - 0.2 * sin(u * 0.95 + 0.6) - 0.07 * sin(u * 2.9)); }
float seamWin(float u) { return smoothstep(${(SEAM.half + 0.1).toFixed(2)}, ${(SEAM.half - 1.1).toFixed(2)}, abs(u)); }`

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const HEIGHT = /* glsl */ `
precision highp float;
uniform sampler2D tPrint; uniform vec4 uRect; uniform float uLoose; varying vec2 vUv;
${SEAM_GLSL}
vec2 cubic(vec2 p) { // B-spline, four bilinear taps
  vec2 size = vec2(512.0, 640.0), st = vec2(p.x / 48.0 + 0.5, p.y / 60.0 + 0.5) * size - 0.5, i = floor(st), f = st - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 0.5 + w1 / g0) / size, b = (i + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * texture2D(tPrint, a).rg + g1.x * texture2D(tPrint, vec2(b.x, a.y)).rg)
       + g1.y * (g0.x * texture2D(tPrint, vec2(a.x, b.y)).rg + g1.x * texture2D(tPrint, b).rg);
}
void main() {
  vec2 p = uRect.xy + (vUv - 0.5) * uRect.zw;
  vec2 s = seamUV(p);
  float win = seamWin(s.x), side = clamp(s.y / 0.07, -1.0, 1.0), d = abs(s.y);
  // the two sides slid half a period against each other; before it settles the strain reaches far into the ridges
  float slip = 0.25 * win * side * mix(exp(-d * 1.5), exp(-d * 0.42) + 0.5 * sin(s.x * 2.1 + d * 1.9) * d * exp(-d * 0.9), uLoose);
  vec2 g = cubic(p - SN * slip);
  float c = clamp((g.r * 2.0 - 1.0) / 0.9, -1.0, 1.0), t = acos(c) / 3.14159265;
  float ridge = 1.08 - sqrt(t * t + 0.0064) - 0.10 * sin(3.14159265 * t) * (1.0 - t);
  float h = 0.36 * g.g * ridge * (1.0 + uLoose * 0.35 * win * exp(-d * 0.5) * sin(s.x * 1.7 + s.y * 0.8));
  h += win * (side * 0.05 * exp(-d * 1.3) - 0.17 * exp(-d * d * 60.0));
  h += 0.035 * sin(p.x * 0.31 + 1.3 * sin(p.y * 0.17)) * sin(p.y * 0.27 + 0.7);
  gl_FragColor = vec4(h, 0.0, 0.0, 1.0);
}`
const RELIEF = /* glsl */ `
precision highp float;
uniform sampler2D tH; uniform vec4 uRect; uniform vec2 uPx; uniform vec3 uSun; varying vec2 vUv;
${SEAM_GLSL}
float H(vec2 o) { return texture2D(tH, vUv + o / uRect.zw).r; }
void main() {
  vec2 e = uPx * uRect.zw;
  float h = H(vec2(0.0));
  vec2 g = vec2(H(vec2(e.x, 0.0)) - H(vec2(-e.x, 0.0)), H(vec2(0.0, e.y)) - H(vec2(0.0, -e.y))) / (2.0 * e);
  // sun: march over the relief, keep the narrowest clearance for a soft edge
  vec2 dir = normalize(uSun.xz * vec2(1.0, -1.0)); float slope = uSun.y / length(uSun.xz), lit = 1.0;
  slope -= dot(swellSlope(uRect.xy + (vUv - 0.5) * uRect.zw), dir);
  for (int i = 1; i <= 34; i++) { float t = 0.045 * float(i); lit = min(lit, 0.5 + 6.5 * (h + 0.006 + t * slope - H(dir * t)) / (t + 0.12)); }
  gl_FragColor = vec4(h, -g.x, g.y, smoothstep(0.0, 1.0, clamp(lit, 0.0, 1.0)));
}`

const pause = () => new Promise((r) => setTimeout(r))

export async function bakeRelief(THREE, renderer) {
  const src = await new THREE.TextureLoader().loadAsync('/textures/ridges/print.webp')
  src.colorSpace = THREE.NoColorSpace
  src.generateMipmaps = false
  src.minFilter = THREE.LinearFilter
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2))
  const rect = new THREE.Vector4()
  const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false })
  const mH = mk(HEIGHT, { tPrint: { value: src }, uRect: { value: rect }, uLoose: { value: 0 } })
  const mR = mk(RELIEF, { tH: { value: null }, uRect: { value: rect }, uPx: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector3(...SUN) } })
  const quad = new THREE.Mesh(geo, mH), scene = new THREE.Scene(), cam = new THREE.Camera()
  quad.frustumCulled = false
  scene.add(quad)
  const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }

  async function make(w, h, cx, cy, sx, sy, loose, tiles) {
    const a = new THREE.WebGLRenderTarget(w, h, { ...opts, format: THREE.RedFormat })
    const b = new THREE.WebGLRenderTarget(w, h, { ...opts, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 })
    for (const [m, rt] of [[mH, a], [mR, b]]) {
      quad.material = m
      renderer.setRenderTarget(rt)
      const ready = renderer.compileAsync(scene, cam)
      renderer.setRenderTarget(null)
      await ready
      for (let i = 0; i < tiles; i += 1) {
        rect.set(cx, cy, sx, sy)
        mH.uniforms.uLoose.value = loose
        mR.uniforms.tH.value = a.texture
        mR.uniforms.uPx.value.set(1 / w, 1 / h)
        rt.scissorTest = true
        rt.scissor.set(0, Math.floor((h * i) / tiles), w, Math.ceil(h / tiles) + 1)
        if (rt === b) rt.texture.generateMipmaps = i === tiles - 1 || i === 0
        const auto = renderer.autoClear
        renderer.autoClear = false
        renderer.setRenderTarget(rt)
        renderer.render(scene, cam)
        renderer.setRenderTarget(null)
        renderer.autoClear = auto
        await pause()
      }
      rt.scissorTest = false
    }
    a.dispose()
    return b
  }
  const main = await make(1536, 1920, 0, 0, MAP[0], MAP[1], 0, 8)
  const patch = await make(512, 512, SEAM.x, SEAM.y, PATCH, PATCH, 1, 2)
  for (const o of [src, geo, mH, mR]) o.dispose()
  return { main, patch }
}

/** Tiling sand grain: normal in RG, tone in B, rare bright facets in A. */
export async function makeGrain(THREE, n = 512) {
  let seed = 9
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const layer = (step) => { // smooth periodic noise
    const m = n / step, g = Float32Array.from({ length: m * m }, rnd), out = new Float32Array(n * n)
    for (let y = 0; y < n; y += 1) {
      const fy = y / step, y0 = Math.floor(fy), ty = fy - y0, wy = ty * ty * (3 - 2 * ty), r0 = (y0 % m) * m, r1 = ((y0 + 1) % m) * m
      for (let x = 0; x < n; x += 1) {
        const fx = x / step, x0 = Math.floor(fx), tx = fx - x0, wx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % m
        out[y * n + x] = (g[r0 + x0] * (1 - wx) + g[r0 + x1] * wx) * (1 - wy) + (g[r1 + x0] * (1 - wx) + g[r1 + x1] * wx) * wy
      }
    }
    return out
  }
  const a = layer(2)
  await pause()
  const b = layer(4)
  await pause()
  const c = layer(16)
  await pause()
  const h = new Float32Array(n * n), data = new Uint8Array(n * n * 4)
  for (let i = 0; i < h.length; i += 1) h[i] = a[i] * 0.55 + b[i] * 0.75 + c[i] * 0.9
  await pause()
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    const i = y * n + x, dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]
    data[i * 4] = 127.5 - dx * 120
    data[i * 4 + 1] = 127.5 - dy * 120
    data[i * 4 + 2] = Math.min(255, h[i] * 116)
    data[i * 4 + 3] = rnd() > 0.992 ? 120 + rnd() * 135 : 0
  }
  const t = new THREE.DataTexture(data, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
