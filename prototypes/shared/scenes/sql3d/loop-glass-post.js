/**
 * Output stage of ?sql=loop-glass, same curve and grade as harvest/orbit-post-cine.js. Only `region` (the part of the frame that
 * holds the glass, fractions from the top left) is drawn into the 4x MSAA target; the rest is the flat page colour.
 * Two bloom sizes: half resolution for the tight halo, quarter for the soft one. `paper`: lay the scene over that colour by its alpha.
 */
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const BRIGHT = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
vec3 tap(float x, float y) { return min(texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb, vec3(9.0)); }
void main() {
  vec3 c = 0.25 * (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0));
  float br = max(max(c.r, c.g), c.b), s = clamp(br - 0.55, 0.0, 1.0);
  gl_FragColor = vec4(c * max(s * s * 0.5, br - 1.05) / max(br, 1e-4), 1.0);
}`
const BLUR = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
  c += (texture2D(tSrc, vUv + uDir * 1.3846154).rgb + texture2D(tSrc, vUv - uDir * 1.3846154).rgb) * 0.3162162;
  c += (texture2D(tSrc, vUv + uDir * 3.2307692).rgb + texture2D(tSrc, vUv - uDir * 3.2307692).rgb) * 0.0702703;
  gl_FragColor = vec4(c, 1.0);
}`
const COMPOSITE = /* glsl */ `
uniform sampler2D tScene; uniform sampler2D tB1; uniform sampler2D tB2; uniform vec4 uRegion; uniform vec3 uBack; uniform vec4 uPaper;
uniform float uTime; uniform float uExposure; uniform float uBloom; uniform float uGrain; varying vec2 vUv;
vec3 aces(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = IN * (c / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(OUT * c, 0.0, 1.0);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 r = (vUv - uRegion.xy) / uRegion.zw;
  float in01 = (uRegion.x > 0.0 ? smoothstep(0.0, 0.1, r.x) : 1.0) * (uRegion.y > 0.0 ? smoothstep(0.0, 0.1, r.y) : 1.0);
  vec4 t = in01 > 0.0 ? texture2D(tScene, r) : vec4(0.0);
  float a = clamp(t.a, 0.0, 1.0) * in01;
  vec3 c = uPaper.a > 0.5 ? t.rgb / max(t.a, 1e-3)
    : mix(uBack, t.rgb, in01) + (in01 > 0.0 ? (texture2D(tB1, r).rgb * 0.55 + texture2D(tB2, r).rgb * 0.75) * uBloom * in01 : vec3(0.0));
  c = aces(c * uExposure);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(0.97, 1.0, 1.05), vec3(1.02, 1.0, 0.975), smoothstep(0.08, 0.55, l));
  float n = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) + hash(gl_FragCoord.yx * 1.37 + fract(uTime * 3.17) * 71.0) - 1.0;
  c *= 1.0 + n * uGrain;
  gl_FragColor = vec4(uPaper.a > 0.5 ? mix(uPaper.rgb, c, a) : c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += n * 0.0022 * (1.0 - uPaper.a);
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
  const comp = mk(COMPOSITE, {
    tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, uRegion: { value: new THREE.Vector4(0, 0, 1, 1) }, uBack: { value: new THREE.Color() },
    uPaper: { value: new THREE.Vector4() }, uTime: { value: 0 }, uExposure: { value: 1 }, uBloom: { value: 0 }, uGrain: { value: 0 },
  })
  const opts = { type: THREE.HalfFloatType, depthBuffer: false }
  const hdr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const [hA, hB, qA, qB] = [0, 0, 0, 0].map(() => new THREE.WebGLRenderTarget(2, 2, opts))
  const size = new THREE.Vector2()

  function pass(rend, mat, out) { quad.material = mat; rend.setRenderTarget(out); rend.render(flat, cam) }
  function soften(rend, src, x, y, out) { blur.uniforms.tSrc.value = src.texture; blur.uniforms.uDir.value.set(x / out.width, y / out.height); pass(rend, blur, out) }

  function render(rend, scene, camera, target, { time, region, back, paper, exposure, bloom = 0, grain }) {
    rend.getDrawingBufferSize(size)
    const W = target ? target.width : size.x, H = target ? target.height : size.y
    const x = Math.round(region[0] * W), w = Math.max(4, Math.round(region[2] * W) - x), h = Math.max(4, Math.round(region[3] * H))
    if (hdr.width !== w || hdr.height !== h) {
      hdr.setSize(w, h)
      for (const [t, s] of [[hA, 1], [hB, 1], [qA, 2], [qB, 2]]) t.setSize(Math.max(2, w >> s), Math.max(2, h >> s))
    }
    const clearAlpha = rend.getClearAlpha()
    if (paper) rend.setClearAlpha(0)
    camera.setViewOffset(W, H, x, 0, w, h)
    rend.setRenderTarget(hdr)
    rend.render(scene, camera)
    camera.clearViewOffset()
    rend.setClearAlpha(clearAlpha)
    if (!paper) {
      bright.uniforms.tSrc.value = hdr.texture
      bright.uniforms.uTexel.value.set(1 / w, 1 / h)
      pass(rend, bright, hA)
      soften(rend, hA, 1.3, 0, hB); soften(rend, hB, 0, 1.3, hA)
      soften(rend, hA, 1.6, 0, qA); soften(rend, qA, 0, 1.6, qB); soften(rend, qB, 3.4, 0, qA); soften(rend, qA, 0, 3.4, qB)
    }
    const u = comp.uniforms
    u.tScene.value = hdr.texture; u.tB1.value = hA.texture; u.tB2.value = qB.texture
    u.uRegion.value.set(x / W, 1 - h / H, w / W, h / H)
    u.uBack.value.copy(back)
    u.uPaper.value.set(paper?.r ?? 0, paper?.g ?? 0, paper?.b ?? 0, paper ? 1 : 0)
    u.uTime.value = time; u.uExposure.value = exposure; u.uBloom.value = bloom; u.uGrain.value = grain
    pass(rend, comp, target)
  }

  /** Build every program without blocking, each for the kind of target it draws into. */
  async function compile(rend, scene, camera) {
    const before = rend.getRenderTarget()
    for (const [s, c, mat, out] of [[scene, camera, null, hdr], [flat, cam, bright, hA], [flat, cam, blur, hA], [flat, cam, comp, null]]) {
      if (mat) quad.material = mat
      rend.setRenderTarget(out)
      const done = rend.compileAsync(s, c)
      rend.setRenderTarget(before)
      await done
    }
  }
  return { render, compile, dispose() { for (const o of [geo, bright, blur, comp, hdr, hA, hB, qA, qB]) o.dispose() } }
}
