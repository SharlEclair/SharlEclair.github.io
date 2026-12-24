// Parts of ?sql=archive: easing, the camera rig (same behaviour as the fraud scene's) and a line of light with depth of field.
const RAD = Math.PI / 180
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const seg = (p, a, b) => clamp((p - a) / (b - a))
export const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
export const smooth = (a, b, p) => { const t = seg(p, a, b); return t * t * (3 - 2 * t) }
export const bump = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p))

/** Cubic Hermite through camera keys: p, target x y z, azimuth, elevation (degrees), frame height, screen anchor x y, roll. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h)
  const slope = (k, c) => (k === 0 || k === keys.length - 1 ? 0 : (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0]))
  const t2 = t * t, t3 = t2 * t
  for (let c = 1; c < a.length; c += 1) out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1, c)
  return out
}

export function createRig(THREE, KEYS) {
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 90)
  const u = {
    uRes: { value: new THREE.Vector2(1, 1) }, uLeft: { value: new THREE.Vector2(-0.30, 0.16) }, uFocus: { value: 10 }, uAp: { value: 60 },
    uCocMax: { value: 26 }, uLight: { value: 0 }, uT: { value: 0 },
  }
  const T = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), tmp = new THREE.Vector3(), cam = []
  const TAN = Math.tan(13 * RAD)
  let aspect = 1, pxH = 900, cssW = 1, cssH = 1
  return {
    camera, u,
    resize(w, h, dpr = 1) {
      aspect = w / h; pxH = h * dpr; cssW = w; cssH = h
      u.uRes.value.set(w * dpr, h * dpr)
      u.uLeft.value.set(...(aspect > 1.3 ? [-0.30, 0.16] : [-3, -2.9]))
      camera.aspect = aspect
      camera.updateProjectionMatrix()
    },
    /** `at` is the point to focus on, `k` how much it matters over the target itself. */
    aim(p, sx, sy, at, k) {
      track(KEYS, p, cam)
      const wide = smooth(0.75, 1.45, aspect)
      const [, tx, ty, tz, az, el, H0, ax0, ay0, roll] = cam
      const H = H0 * lerp(1.7, 1, wide), ax = lerp(0.5, ax0, wide), ay = lerp(0.41 - 0.1 * smooth(0.24, 0.42, p), ay0, wide) + (cssH < 600 ? 31 / cssH * wide : 0) // low screens: centred below the header
      const a = (az + sx * 1.4) * RAD, e = (el - sy) * RAD, dist = H / (2 * TAN)
      dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
      T.set(tx, ty, tz)
      camera.position.copy(T).addScaledVector(dir, dist)
      camera.up.set(0, 1, 0)
      camera.lookAt(T)
      camera.rotateZ(roll * RAD)
      camera.updateMatrixWorld()
      right.setFromMatrixColumn(camera.matrixWorld, 0)
      up.setFromMatrixColumn(camera.matrixWorld, 1)
      camera.position.addScaledVector(right, -(ax - 0.5) * H * aspect).addScaledVector(up, (ay - 0.5) * H)
      camera.updateMatrixWorld()
      const s = pxH / 900
      u.uFocus.value = lerp(dist, -tmp.copy(at).sub(camera.position).dot(dir), k)
      u.uAp.value = lerp(70, 210, smooth(5, 2.2, H)) * s
      u.uCocMax.value = 26 * s
    },
    /** Where a world point lands on the stage, in CSS pixels. */
    place(x, y, z) { tmp.set(x, y, z).project(camera); return [(tmp.x / 2 + 0.5) * cssW, (0.5 - tmp.y / 2) * cssH] },
  }
}

export const COMMON = /* glsl */ `
precision highp float;
uniform vec2 uRes, uLeft; uniform float uFocus, uAp, uCocMax, uLight, uT;
float cocAt(float w) { return min(uAp * abs(w - uFocus) / (w * uFocus), uCocMax); }
float leftFade(vec4 c) { return smoothstep(uLeft.x, uLeft.y, c.x / c.w); }
float h1(float n) { return fract(sin(n * 12.9898 + 4.137) * 43758.5453); }
vec3 h3(float n) { return vec3(h1(n), h1(n + 17.3), h1(n + 41.7)); }`

/** Vertex: a strip of half width `rw` (world) along p0 -> p1. vLn = signed distance in pixels, half width, softness, thinness. */
export const LINE = /* glsl */ `
varying vec4 vLn;
float facing; // 1 across the view, 0 when the line runs straight at the lens (there a strip folds over itself)
void line(vec3 p0, vec3 p1, float side, float rw) {
  mat4 VP = projectionMatrix * viewMatrix;
  vec4 c0 = VP * vec4(p0, 1.0), c1 = VP * vec4(p1, 1.0);
  vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * uRes; float l = length(d); d = l < 1e-6 ? vec2(1.0, 0.0) : d / l;
  facing = l * 0.5 / max(length(p1 - p0) * uRes.y * 0.5 * projectionMatrix[1][1] / max(c0.w, 0.05), 1e-6);
  float px = rw * uRes.y * 0.5 * projectionMatrix[1][1] / max(c0.w, 0.05), half_ = max(px, 0.55), soft = 0.6 + cocAt(max(c0.w, 0.05)) * 0.9, w = half_ + soft;
  vLn = vec4(side * w, half_, soft, min(px / 0.55, 1.0));
  gl_Position = vec4(c0.xy + vec2(-d.y, d.x) * side * w * 2.0 / uRes * c0.w, c0.zw);
}`

/** A strip with `n` segments, drawn once per instance; position.x runs 0 to 1, position.y is the side. */
export function stripGeo(THREE, n, count) {
  const g = new THREE.InstancedBufferGeometry(), p = new Float32Array((n + 1) * 6), ix = new Uint32Array(n * 6)
  for (let i = 0; i <= n; i += 1) p.set([i / n, -1, 0, i / n, 1, 0], i * 6)
  for (let i = 0; i < n; i += 1) ix.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6)
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  g.setIndex(new THREE.BufferAttribute(ix, 1))
  g.setAttribute('iId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => i), 1))
  g.instanceCount = count
  return g
}
export const over = (THREE) => ({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
