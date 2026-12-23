/**
 * Output stage of ?fraud=counterfeit: scene (4x MSAA, HDR, only the part of the frame that holds the cards) -> quarter-res lens blur
 * weighted by the circle of confusion the scene writes into alpha -> quarter-res bloom -> composite.
 * Dark: ACES, lifted onto the exact page colour. Light: no tone curve below the paper white, so paper stays paper.
 */
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uMode; varying vec2 vUv;
vec4 tap(float x, float y) {
  vec4 t = texture2D(tSrc, vUv + vec2(x, y) * uTexel);
  if (uMode < 0.5) return vec4(min(t.rgb, vec3(6.0)) * t.a, t.a);
  vec3 c = min(t.rgb, vec3(10.0)); float br = max(max(c.r, c.g), c.b), s = clamp(br - 0.75, 0.0, 0.9);
  return vec4(c * max(s * s / 1.8, br - 1.2) / max(br, 1e-4), 1.0);
}
void main() { gl_FragColor = 0.25 * (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0)); }`
const BLUR = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(tSrc, vUv) * 0.227027
    + (texture2D(tSrc, vUv + uDir * 1.3846154) + texture2D(tSrc, vUv - uDir * 1.3846154)) * 0.3162162
    + (texture2D(tSrc, vUv + uDir * 3.2307692) + texture2D(tSrc, vUv - uDir * 3.2307692)) * 0.0702703;
}`
const COMP = /* glsl */ `
uniform sampler2D tScene; uniform sampler2D tSoft; uniform sampler2D tBloom; uniform vec4 uRegion; uniform vec4 uFade; uniform vec3 uBack;
uniform float uPaper; uniform float uTime; uniform float uExposure; uniform float uBloom; uniform float uGrain; varying vec2 vUv;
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
  float in01 = smoothstep(uFade.x, uFade.y, vUv.x) * smoothstep(uFade.z, uFade.w, vUv.y);
  vec3 c = uBack;
  if (in01 > 0.0) {
    vec4 t = texture2D(tScene, r), s = texture2D(tSoft, r);
    c = mix(t.rgb, s.rgb / max(s.a, 1e-3), smoothstep(0.04, 0.4, t.a) * step(1e-3, s.a));
    float n = (hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5) * uGrain;
    if (uPaper > 0.5) {
      vec3 k = max(c - 0.82, 0.0);
      c = min(c, 0.82) + 0.18 * k / (k + 0.18);
      c *= 1.0 + n * clamp(distance(c, uBack) * 4.0, 0.0, 1.0);
    } else {
      c = aces((c + texture2D(tBloom, r).rgb * uBloom) * uExposure);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.95, 1.0, 1.07), vec3(1.02, 1.0, 0.975), smoothstep(0.04, 0.5, l));
      c = uBack + c * (1.0 + n) * (1.0 - uBack);
    }
    c = mix(uBack, c, in01);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

export function createPost(THREE) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
  const quad = new THREE.Mesh(geo)
  quad.frustumCulled = false
  const flat = new THREE.Scene().add(quad), cam = new THREE.Camera()
  const mk = (fragmentShader, u) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])),
  })
  const down = mk(DOWN, { tSrc: null, uTexel: new THREE.Vector2(), uMode: 0 })
  const blur = mk(BLUR, { tSrc: null, uDir: new THREE.Vector2() })
  const comp = mk(COMP, {
    tScene: null, tSoft: null, tBloom: null, uRegion: new THREE.Vector4(), uFade: new THREE.Vector4(), uBack: new THREE.Color(), uPaper: 0, uTime: 0, uExposure: 1, uBloom: 0, uGrain: 0,
  })
  const opts = { type: THREE.HalfFloatType, depthBuffer: false }
  const hdr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const soft = new THREE.WebGLRenderTarget(2, 2, opts), glow = new THREE.WebGLRenderTarget(2, 2, opts), tmp = new THREE.WebGLRenderTarget(2, 2, opts)
  const size = new THREE.Vector2()

  function pass(rend, mat, out) {
    quad.material = mat
    rend.setRenderTarget(out)
    rend.render(flat, cam)
  }
  function spread(rend, rt, steps) {
    for (const s of steps) {
      blur.uniforms.tSrc.value = rt.texture; blur.uniforms.uDir.value.set(s / rt.width, 0)
      pass(rend, blur, tmp)
      blur.uniforms.tSrc.value = tmp.texture; blur.uniforms.uDir.value.set(0, s / rt.height)
      pass(rend, blur, rt)
    }
  }
  const SOFT = [1, 1.7], GLOW = [1, 2.4]

  /** region: left, top, right, bottom of the drawn part of the frame. fade: page fractions, x from the left, y from the bottom. */
  function render(rend, scene, camera, target, { time, region, fade, back, paper, exposure, bloom, grain }) {
    rend.getDrawingBufferSize(size)
    const fw = target ? target.width : size.x, fh = target ? target.height : size.y
    const x = Math.round(region[0] * fw), w = Math.max(4, Math.round(region[2] * fw) - x), h = Math.max(4, Math.round(region[3] * fh))
    if (hdr.width !== w || hdr.height !== h) {
      hdr.setSize(w, h)
      for (const t of [soft, glow, tmp]) t.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2))
    }
    camera.setViewOffset(fw, fh, x, 0, w, h)
    rend.setRenderTarget(hdr)
    rend.render(scene, camera)
    camera.clearViewOffset()

    down.uniforms.tSrc.value = hdr.texture
    down.uniforms.uTexel.value.set(1 / w, 1 / h)
    down.uniforms.uMode.value = 0
    pass(rend, down, soft)
    spread(rend, soft, SOFT)
    if (!paper) {
      down.uniforms.uMode.value = 1
      pass(rend, down, glow)
      spread(rend, glow, GLOW)
    }
    const u = comp.uniforms
    u.tScene.value = hdr.texture; u.tSoft.value = soft.texture; u.tBloom.value = glow.texture
    u.uRegion.value.set(x / fw, 1 - h / fh, w / fw, h / fh)
    u.uFade.value.fromArray(fade)
    u.uBack.value.copy(back)
    u.uPaper.value = paper ? 1 : 0
    u.uTime.value = time; u.uExposure.value = exposure; u.uBloom.value = bloom; u.uGrain.value = grain
    pass(rend, comp, target)
  }

  /** Builds every program without blocking, against the targets render() uses. */
  async function compile(rend, scene, camera) {
    const before = rend.getRenderTarget()
    for (const [s, c, mat, out] of [[scene, camera, null, hdr], [flat, cam, down, soft], [flat, cam, blur, soft], [flat, cam, comp, null]]) {
      if (mat) quad.material = mat
      rend.setRenderTarget(out)
      const done = rend.compileAsync(s, c)
      rend.setRenderTarget(before)
      await done
      await new Promise((r) => setTimeout(r))
    }
  }

  return { render, compile, hdr, dispose() { for (const o of [geo, down, blur, comp, hdr, soft, glow, tmp]) o.dispose() } }
}
