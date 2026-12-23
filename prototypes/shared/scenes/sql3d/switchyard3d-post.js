/**
 * Lean post stack for the switchyard. Same look as harvest/orbit-post-cine.js (ACES, soft bloom, vignette, grain) at less than
 * half its cost on an integrated GPU: no depth resolve on the MSAA target and one quarter-res bloom instead of a half-res chain.
 * The light theme shares the target and the final pass but skips bloom, tone curve and grade, so the paper colour stays exact.
 */
import { pause } from './switchyard3d-tex.js'

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

const BRIGHT = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel;
varying vec2 vUv;
vec3 tap(vec2 o) { return min(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(6.0)); }
void main() {
  vec3 c = 0.25 * (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0)));
  float br = max(max(c.r, c.g), c.b);
  float k = clamp(br - 0.3, 0.0, 0.8);
  gl_FragColor = vec4(c * max(k * k / 1.6, br - 0.7) / max(br, 1e-4), 1.0);
}`

const BLUR = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
  c += (texture2D(tSrc, vUv + uDir * 1.3846154).rgb + texture2D(tSrc, vUv - uDir * 1.3846154).rgb) * 0.3162162;
  c += (texture2D(tSrc, vUv + uDir * 3.2307692).rgb + texture2D(tSrc, vUv - uDir * 3.2307692).rgb) * 0.0702703;
  gl_FragColor = vec4(c, 1.0);
}`

const FINAL = /* glsl */ `
uniform sampler2D tScene; uniform sampler2D tBloom;
uniform float uAspect; uniform float uTime; uniform float uBloom; uniform float uExposure; uniform float uPaper;
varying vec2 vUv;
vec3 aces(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = IN * (c / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(OUT * c, 0.0, 1.0);
}
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  float n = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5;
  if (uPaper < 0.5) {
    c = aces((c + texture2D(tBloom, vUv).rgb * uBloom) * uExposure);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(vec3(0.95, 1.0, 1.07), vec3(1.03, 1.0, 0.965), smoothstep(0.04, 0.5, l));
    vec2 v = (vUv - 0.5) * vec2(uAspect, 1.0);
    c = mix(c, vec3(0.00243, 0.00243, 0.00304), 0.75 * smoothstep(0.45, 1.05, length(v * vec2(0.85, 1.0))));
    c *= 1.0 + n * 0.07;
  }
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += n * 0.0055;
}`

export function createYardPost(THREE) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2))
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const mesh = new THREE.Mesh(geo)
  mesh.frustumCulled = false
  const quad = new THREE.Scene()
  quad.add(mesh)
  const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false })
  const val = (value) => ({ value })
  const mBright = mk(BRIGHT, { tSrc: val(null), uTexel: val(new THREE.Vector2()) })
  const mBlur = mk(BLUR, { tSrc: val(null), uDir: val(new THREE.Vector2()) })
  const mFinal = mk(FINAL, { tScene: val(null), tBloom: val(null), uAspect: val(1), uTime: val(0), uBloom: val(0.6), uExposure: val(1.15), uPaper: val(0) })

  const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }
  const hdr = new THREE.WebGLRenderTarget(2, 2, { ...opts, depthBuffer: true, samples: 4, resolveDepthBuffer: false }) // resolving depth nobody reads costs 5 ms on Intel UHD
  const qA = new THREE.WebGLRenderTarget(2, 2, opts), qB = new THREE.WebGLRenderTarget(2, 2, opts)
  const buf = new THREE.Vector2()

  function pass(rend, mat, out) {
    mesh.material = mat
    rend.setRenderTarget(out)
    rend.render(quad, cam)
  }

  function render(rend, scene, camera, target, { time = 0, paper = false, before } = {}) {
    rend.getDrawingBufferSize(buf)
    const w = Math.max(4, target ? target.width : buf.x), h = Math.max(4, target ? target.height : buf.y)
    if (hdr.width !== w || hdr.height !== h) { hdr.setSize(w, h); qA.setSize(w >> 2, h >> 2); qB.setSize(w >> 2, h >> 2) }
    const auto = rend.autoClear
    rend.autoClear = true
    before?.(w, h)
    rend.setRenderTarget(hdr)
    rend.render(scene, camera)
    if (!paper) {
      mBright.uniforms.tSrc.value = hdr.texture
      mBright.uniforms.uTexel.value.set(1 / w, 1 / h)
      rend.autoClear = false
      pass(rend, mBright, qA)
      for (const spread of [1, 2.2]) {
        mBlur.uniforms.tSrc.value = qA.texture; mBlur.uniforms.uDir.value.set(spread / qA.width, 0); pass(rend, mBlur, qB)
        mBlur.uniforms.tSrc.value = qB.texture; mBlur.uniforms.uDir.value.set(0, spread / qA.height); pass(rend, mBlur, qA)
      }
    }
    const u = mFinal.uniforms
    u.tScene.value = hdr.texture; u.tBloom.value = qA.texture
    u.uAspect.value = w / h; u.uTime.value = time; u.uPaper.value = paper ? 1 : 0
    pass(rend, mFinal, target ?? null)
    rend.autoClear = auto
  }

  // Ahead of the first frame: link() starts the programs, each against the kind of target it draws into, warm() uses each once
  const uses = [[mBright, qA], [mBlur, qA], [mFinal, null]]
  function link(rend) {
    const bound = rend.getRenderTarget()
    const jobs = uses.map(([m, out]) => { mesh.material = m; rend.setRenderTarget(out); return rend.compileAsync(quad, cam) })
    rend.setRenderTarget(bound)
    return Promise.all(jobs)
  }
  async function warm(rend) {
    const bound = rend.getRenderTarget()
    for (const [m, out] of uses) { pass(rend, m, out); await pause() }
    rend.setRenderTarget(bound)
  }

  function dispose() {
    for (const d of [hdr, qA, qB, mBright, mBlur, mFinal, geo]) d.dispose()
  }
  return { render, link, warm, dispose, target: hdr }
}
