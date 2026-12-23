/**
 * Output stage of ?sql=loop-monolith. Only `region` (fractions from the top left) is rendered with 4x MSAA, the rest of the frame is
 * the flat page colour. Bloom at quarter resolution, ACES, a light split tone, grain, and one step of dither so the mist never bands.
 * The scene is drawn over black and the page colour is added after the tone curve, so empty mist is exactly the page colour.
 * Light theme: pass `paper` and the scene is laid over that colour by its (premultiplied) alpha.
 */
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const BRIGHT = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
vec3 tap(float x, float y) { return min(texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb, vec3(8.0)); }
void main() {
  vec3 c = 0.25 * (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0));
  float br = max(max(c.r, c.g), c.b), s = clamp(br - 0.5, 0.0, 0.9);
  gl_FragColor = vec4(c * max(s * s / 1.8, br - 0.95) / max(br, 1e-4), 1.0);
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
uniform sampler2D tScene; uniform sampler2D tBloom; uniform vec4 uRegion; uniform vec3 uBack; uniform vec4 uPaper;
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
  float in01 = (uRegion.x > 0.0 ? smoothstep(0.0, 0.16, r.x) : 1.0) * (uRegion.y > 0.0 ? smoothstep(0.0, 0.1, r.y) : 1.0);
  vec3 c = uPaper.a > 0.5 ? uPaper.rgb : uBack;
  float n = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0), m = hash(gl_FragCoord.yx * 1.31 + fract(uTime * 5.77) * 71.0);
  if (in01 > 0.0) {
    vec4 t = texture2D(tScene, r);
    float a = clamp(t.a, 0.0, 1.0);
    vec3 s = uPaper.a > 0.5 ? t.rgb / max(t.a, 1e-3) : t.rgb + texture2D(tBloom, r).rgb * uBloom;
    s = aces(s * uExposure);
    float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
    s *= mix(vec3(0.97, 1.0, 1.05), vec3(1.03, 1.0, 0.965), smoothstep(0.08, 0.55, l));
    s *= 1.0 + (n - 0.5) * uGrain;
    c = uPaper.a > 0.5 ? mix(uPaper.rgb, s, a * in01) : uBack + s * in01 * (1.0 - uBack);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  if (in01 > 0.0) gl_FragColor.rgb += (n + m - 1.0) / 255.0;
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
    tScene: { value: null }, tBloom: { value: null }, uRegion: { value: new THREE.Vector4(0, 0, 1, 1) }, uBack: { value: new THREE.Color() },
    uPaper: { value: new THREE.Vector4() }, uTime: { value: 0 }, uExposure: { value: 1 }, uBloom: { value: 0 }, uGrain: { value: 0 },
  })
  const half = { type: THREE.HalfFloatType, depthBuffer: false }
  const hdr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const a = new THREE.WebGLRenderTarget(2, 2, half), b = new THREE.WebGLRenderTarget(2, 2, half)
  const size = new THREE.Vector2()

  function pass(rend, mat, out) {
    quad.material = mat
    rend.setRenderTarget(out)
    rend.render(flat, cam)
  }

  function render(rend, scene, camera, target, { time, region, back, paper, exposure, bloom = 0, grain }) {
    rend.getDrawingBufferSize(size)
    const W = target ? target.width : size.x, H = target ? target.height : size.y
    const x = Math.round(region[0] * W), w = Math.max(4, Math.round(region[2] * W) - x), h = Math.max(4, Math.round(region[3] * H))
    if (hdr.width !== w || hdr.height !== h) {
      hdr.setSize(w, h)
      a.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2))
      b.setSize(a.width, a.height)
    }
    camera.setViewOffset(W, H, x, 0, w, h)
    rend.setRenderTarget(hdr)
    rend.render(scene, camera)
    camera.clearViewOffset()
    if (!paper) {
      bright.uniforms.tSrc.value = hdr.texture
      bright.uniforms.uTexel.value.set(1 / w, 1 / h)
      pass(rend, bright, a)
      for (let i = 0; i < 2; i += 1) {
        const s = i ? 2.4 : 1
        blur.uniforms.tSrc.value = a.texture
        blur.uniforms.uDir.value.set(s / a.width, 0)
        pass(rend, blur, b)
        blur.uniforms.tSrc.value = b.texture
        blur.uniforms.uDir.value.set(0, s / a.height)
        pass(rend, blur, a)
      }
    }
    const u = comp.uniforms
    u.tScene.value = hdr.texture
    u.tBloom.value = a.texture
    u.uRegion.value.set(x / W, 1 - h / H, w / W, h / H)
    u.uBack.value.copy(back)
    u.uPaper.value.set(paper?.r ?? 0, paper?.g ?? 0, paper?.b ?? 0, paper ? 1 : 0)
    u.uTime.value = time
    u.uExposure.value = exposure
    u.uBloom.value = bloom
    u.uGrain.value = grain
    pass(rend, comp, target)
  }

  /** Builds every program without blocking, each for the target it really draws into, and uses each pass once, one per task. */
  async function compile(rend, scene, camera) {
    const jobs = [[scene, camera, null, hdr], [flat, cam, bright, a], [flat, cam, blur, a], [flat, cam, comp, null]]
    const before = rend.getRenderTarget()
    for (const [s, c, mat, out] of jobs) {
      if (mat) quad.material = mat
      rend.setRenderTarget(out)
      const done = rend.compileAsync(s, c)
      rend.setRenderTarget(before)
      await done
      if (mat) { pass(rend, mat, out); rend.setRenderTarget(before) }
      await new Promise((r) => setTimeout(r))
    }
  }

  return {
    render, compile,
    dispose() { for (const o of [geo, bright, blur, comp, hdr, a, b]) o.dispose() },
  }
}
