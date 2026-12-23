/**
 * Output stage of ?fraud=current. The scene is drawn premultiplied into a plain half-float target (every shape softens its own
 * edge, so no MSAA and no depth), then laid over the exact page colour by its alpha. Bloom at quarter resolution, ACES, fine grain.
 */
import { pause } from './current-river.js'

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const BRIGHT = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
vec3 tap(float x, float y) { return min(texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb, vec3(6.0)); }
void main() {
  vec3 c = 0.25 * (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0));
  float br = max(max(c.r, c.g), c.b);
  gl_FragColor = vec4(c * smoothstep(0.35, 1.5, br), 1.0);
}`
const BLUR = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
  c += (texture2D(tSrc, vUv + uDir * 1.3846154).rgb + texture2D(tSrc, vUv - uDir * 1.3846154).rgb) * 0.3162162;
  c += (texture2D(tSrc, vUv + uDir * 3.2307692).rgb + texture2D(tSrc, vUv - uDir * 3.2307692).rgb) * 0.0702703;
  gl_FragColor = vec4(c, 1.0);
}`
const COMP = /* glsl */ `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform vec3 uBack; uniform float uTime, uExposure, uBloom, uGrain, uPaper; varying vec2 vUv;
vec3 aces(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = IN * (c / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(OUT * c, 0.0, 1.0);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec4 t = texture2D(tScene, vUv);
  float a = clamp(t.a, 0.0, 1.0);
  vec3 c = uPaper > 0.5 ? t.rgb / max(t.a, 1e-3) : t.rgb + texture2D(tBloom, vUv).rgb * uBloom;
  c = aces(c * uExposure);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(0.97, 1.0, 1.05), vec3(1.03, 1.0, 0.965), smoothstep(0.08, 0.55, l));
  float g = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5;
  c *= 1.0 + g * uGrain;
  c = uPaper > 0.5 ? mix(uBack, c, a) : c + uBack * (1.0 - a);
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += g / 255.0 * step(0.002, l);
}`

export function createPost(THREE) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
  const quad = new THREE.Mesh(geo)
  quad.frustumCulled = false
  const flat = new THREE.Scene().add(quad), cam = new THREE.Camera()
  const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false })
  const bright = mk(BRIGHT, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } })
  const blur = mk(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } })
  const comp = mk(COMP, { tScene: { value: null }, tBloom: { value: null }, uBack: { value: new THREE.Color() }, uTime: { value: 0 }, uExposure: { value: 1 }, uBloom: { value: 0 }, uGrain: { value: 0 }, uPaper: { value: 0 } })
  const rt = () => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
  const hdr = rt(), qA = rt(), qB = rt(), sz = new THREE.Vector2()
  let W = 0, H = 0
  function pass(rend, mat, out) { quad.material = mat; rend.setRenderTarget(out); rend.render(flat, cam) }

  function render(rend, scene, camera, target, o) {
    rend.getDrawingBufferSize(sz)
    const w = Math.max(2, target ? target.width : sz.x), h = Math.max(2, target ? target.height : sz.y)
    if (w !== W || h !== H) { W = w; H = h; hdr.setSize(w, h); qA.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); qB.setSize(qA.width, qA.height) }
    const auto = rend.autoClear, alpha = rend.getClearAlpha()
    rend.autoClear = true
    rend.setClearAlpha(0)
    rend.setRenderTarget(hdr)
    rend.render(scene, camera)
    rend.setClearAlpha(alpha)
    if (!o.paper) {
      bright.uniforms.tSrc.value = hdr.texture; bright.uniforms.uTexel.value.set(1 / w, 1 / h); pass(rend, bright, qA)
      for (const r of [1.2, 3]) {
        blur.uniforms.tSrc.value = qA.texture; blur.uniforms.uDir.value.set(r / qA.width, 0); pass(rend, blur, qB)
        blur.uniforms.tSrc.value = qB.texture; blur.uniforms.uDir.value.set(0, r / qA.height); pass(rend, blur, qA)
      }
    }
    const u = comp.uniforms
    u.tScene.value = hdr.texture; u.tBloom.value = qA.texture; u.uBack.value.copy(o.back); u.uPaper.value = o.paper ? 1 : 0
    u.uTime.value = o.time; u.uExposure.value = o.exposure; u.uBloom.value = o.paper ? 0 : o.bloom; u.uGrain.value = o.grain
    pass(rend, comp, target ?? null)
    rend.autoClear = auto
  }
  /** Compile without blocking, for the target the scene is really drawn into. */
  async function warm(rend, scene, camera) {
    const prev = rend.getRenderTarget()
    rend.setRenderTarget(hdr)
    const jobs = []
    for (const o of scene.children) { rend.setRenderTarget(hdr); jobs.push(rend.compileAsync(o, camera, scene)); rend.setRenderTarget(prev); await pause() }
    for (const m of [bright, blur, comp]) { quad.material = m; rend.setRenderTarget(m === comp ? null : qA); jobs.push(rend.compileAsync(flat, cam)); rend.setRenderTarget(prev); await pause() }
    await Promise.all(jobs)
  }
  return { render, warm, hdr, dispose() { for (const x of [hdr, qA, qB, bright, blur, comp, geo]) x.dispose() } }
}
