/**
 * Harvest orbit-3d: the photographic Earth, both themes (dark: dawn over the Pacific coast; light: daylight dissolving into paper).
 *
 *   await createPhotoEarth(THREE, { renderer, U, PRE, END, VERT, group, own }) -> { setTheme(dark) }
 *
 * Textures (public/textures/earth): day colour, night lights, and one packed map (R = height, G = land mask / roughness, B = clouds).
 * Rejects if one fails to load, so the page keeps its poster. A cloud sphere floats above the surface and a thin shell draws the
 * atmosphere outside the limb. All detail noise comes from one small tiling texture.
 */

const FRAG_COMMON = /* glsl */`
uniform sampler2D tDay, tNight, tBC, tNoise;
uniform vec3 uSunCol;
varying vec3 vNW;
varying vec3 vPW;
vec2 gUx, gUy;
vec4 tx(sampler2D t, vec2 uv){ return textureGrad(t, uv, gUx, gUy); }
// tiling noise (R, G independent, already fractal); the gradients scale with the frequency
vec2 nz(vec2 uv, float k){ vec2 f = vec2(k, k * 0.5); return textureGrad(tNoise, uv * f, gUx * f, gUy * f).rg; }
// cloud density at a local-space direction (drift along longitude)
float cloudDens(vec3 nlp){
  vec2 uv = eqUv(nlp);
  uv.x += uTime * 0.00006;
  float b = tx(tBC, uv).b;
  float w = nz(uv, 26.0).r * 0.62 + nz(uv + 0.37, 71.0).g * 0.38;
  return smoothstep(0.26, 0.95, b + (w - 0.5) * 0.62 * smoothstep(0.02, 0.3, b));
}
// the same field without the fine breakup: one fetch, enough for shadows and night-side dimming
float cloudSoft(vec3 nlp){ vec2 uv = eqUv(nlp); uv.x += uTime * 0.00006; return smoothstep(0.26, 0.95, tx(tBC, uv).b); }
// sun colour after the atmosphere: red at grazing angles
vec3 sunTint(float nL){ return mix(vec3(1.0, 0.46, 0.2), uSunCol, smoothstep(-0.03, 0.26, nL)); }
void setGrads(vec3 nl){
  vec2 uv = eqUv(nl);
  gUx = dFdx(uv); gUy = dFdy(uv);
  gUx.x -= floor(gUx.x + 0.5); gUy.x -= floor(gUy.x + 0.5);
}
`

const EARTH = (PRE, END) => PRE + FRAG_COMMON + /* glsl */`
void main(){
  vec3 n = normalize(vNW);
  gDx = dFdx(n); gDy = dFdy(n);
  vec3 V = uOrtho > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(cameraPosition - vPW);
  float ndv = max(dot(n, V), 0.0);
  vec3 nl = uToLocal * n;
  setGrads(nl);
  vec2 uv = eqUv(nl);
  vec3 ll = uToLocal * uSun;
  vec3 east = normalize(vec3(nl.z, 0.0, -nl.x) + vec3(1e-4, 0.0, 0.0));
  vec3 north = cross(nl, east);
  float nL = dot(nl, ll);

  vec4 bc = tx(tBC, uv);
  float land = smoothstep(0.3, 0.7, bc.g);
  // relief: forward differences of the height channel plus a fine procedural layer
  float cl = max(sqrt(max(1.0 - nl.y * nl.y, 0.0)), 0.12);
  float hx = tx(tBC, uv + vec2(3.0 / 4096.0, 0.0)).r - bc.r;
  float hy = tx(tBC, uv + vec2(0.0, 3.0 / 2048.0)).r - bc.r;
  vec2 gr = clamp(vec2(hx / (0.0046 * cl), hy / 0.0046), -6.0, 6.0);
  vec2 fine = nz(uv, 90.0);
  float dn = fine.r;
  gr += (fine - 0.5) * 1.5 * (0.3 + bc.r);
  vec3 nb = normalize(nl - 0.0085 * (gr.x * east + gr.y * north) * land);
  float nbL = dot(nb, ll);
  float d = pow(clamp((nbL + 0.07) / 1.07, 0.0, 1.0), 0.92);
  vec3 stint = sunTint(nL);

  // albedo with a subtle high frequency breakup on land
  vec3 alb = tx(tDay, uv).rgb;
  alb = mix(vec3(dot(alb, vec3(0.3, 0.55, 0.15))), alb, 0.72) * vec3(0.94, 0.98, 1.06);
  alb = alb * alb * 1.1 + alb * 0.45;
  alb *= mix(1.0, 0.8 + 0.4 * dn, land * 0.7);
  // cloud shadow: the cloud above the point toward the sun
  vec3 sh = ll - nl * nL;
  float cs = cloudSoft(normalize(nl + sh * 0.007 / max(nL, 0.12)));
  float dayAmt = smoothstep(-0.1, 0.15, nL);
  vec3 base = alb * (1.0 - 0.7 * cs * dayAmt);
  vec3 col = base * stint * d * 1.9;

  // ocean: Fresnel sky reflection and a roughness driven sun glint
  float ocean = 1.0 - land;
  vec3 H = normalize(uSun + V);
  float NH = max(dot(n, H), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  float a = mix(0.07, 0.16, smoothstep(0.0, 0.6, 1.0 - ndv));
  float a2 = a * a;
  float den = NH * NH * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * den * den);
  float NLg = max(nL, 0.0);
  col += uSunCol * min(D * 0.07, 3.0) * (0.3 + 3.0 * F) * NLg * ocean * (1.0 - cs * 0.9);
  col += vec3(0.1, 0.26, 0.7) * F * 0.9 * smoothstep(-0.05, 0.4, nL) * ocean;

  // dark side: faint skylight and warm city lights
  col += base * vec3(0.35, 0.5, 1.0) * 0.02 * (1.0 - dayAmt) * (0.4 + 0.6 * ndv);
  float cd = cloudSoft(nl);
  vec3 lights = tx(tNight, uv).rgb;
  col += lights * vec3(1.0, 0.6, 0.28) * 2.4 * (1.0 - smoothstep(-0.14, 0.03, nL)) * (1.0 - cd * 0.75);

  // twilight band
  col += vec3(0.5, 0.2, 0.28) * 0.07 * exp(-pow(nL / 0.09, 2.0)) * (0.08 + 0.92 * land) * (1.0 - cd * 0.5);

  // aerial perspective and horizon glow
  float fr = 1.0 - ndv;
  float sunSide = smoothstep(-0.4, 0.35, nL);
  float ter = exp(-pow((nL - 0.02) / 0.3, 2.0));
  vec3 hazeCol = mix(vec3(0.17, 0.4, 1.0), vec3(1.0, 0.52, 0.24), ter * 0.7);
  float aer = 1.0 - exp(-2.4 * pow(fr, 2.3));
  col = mix(col, hazeCol * (0.05 + 0.75 * sunSide), aer * 0.62);
  col += hazeCol * pow(fr, 6.0) * (0.05 + 1.4 * sunSide) * 0.9;

  col = applySpot(col, n);
  if (uDark < 0.5) {
    // daylight print: lifted shadows, haze that runs into the paper at the limb
    col = mix(col, base * 1.25, 0.35);
    col = mix(col, cBg * 1.05, clamp(0.10 + 1.15 * pow(fr, 1.7), 0.0, 1.0));
    col = applySpot(col, n);
  }
  gl_FragColor = vec4(col, 1.0);
` + END + `}`

const CLOUD = (PRE, END) => PRE + FRAG_COMMON + /* glsl */`
void main(){
  vec3 n = normalize(vNW);
  gDx = dFdx(n); gDy = dFdy(n);
  vec3 V = uOrtho > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(cameraPosition - vPW);
  float ndv = max(dot(n, V), 0.0);
  vec3 nl = uToLocal * n;
  setGrads(nl);
  vec3 ll = uToLocal * uSun;
  float nL = dot(nl, ll);
  float dens = cloudDens(nl);
  if (dens < 0.004) discard;
  // self shadow: denser cloud on the sun side darkens this texel
  vec3 sh = ll - nl * nL;
  float ds = cloudSoft(normalize(nl + sh * 0.0035));
  float shade = clamp(ds - dens * 0.55, 0.0, 1.0);
  float d = pow(clamp((nL + 0.1) / 1.1, 0.0, 1.0), 0.85);
  vec3 col = sunTint(nL) * d * 2.0 * (1.0 - 0.55 * shade) * vec3(0.97, 0.98, 1.0);
  col += vec3(0.4, 0.5, 0.8) * 0.018;
  float fr = 1.0 - ndv;
  float sunSide = smoothstep(-0.3, 0.3, nL);
  col += vec3(0.5, 0.65, 1.0) * pow(fr, 3.0) * 0.5 * sunSide;      // limb brightening
  float alpha = dens * 0.8 * (1.0 + 0.5 * pow(fr, 2.0));
  alpha *= mix(0.55, 1.0, sunSide);
  col = applySpot(col, n);
  if (uDark < 0.5) {
    col = mix(vec3(0.80, 0.83, 0.86), vec3(1.25), clamp(d * (1.0 - shade), 0.0, 1.0));
    col = applySpot(mix(col, cBg * 1.05, clamp(1.15 * pow(fr, 1.7), 0.0, 1.0)), n);
    alpha = dens * 0.85;
  }
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
` + END + `}`

const SHELL_VERT = /* glsl */`
varying vec3 vNW;
varying vec3 vPW;
void main(){
  vNW = mat3(modelMatrix) * normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`
const SHELL = /* glsl */`
uniform float uOrtho, uShell, uDark;
uniform vec3 uSun;
varying vec3 vNW;
varying vec3 vPW;
void main(){
  vec3 n = normalize(vNW);
  vec3 V = uOrtho > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(cameraPosition - vPW);
  float nd = abs(dot(n, V));
  float rho = uShell * sqrt(max(1.0 - nd * nd, 0.0));
  float h = clamp((rho - 1.0) / (uShell - 1.0), 0.0, 1.0);
  if (rho < 0.999) discard;
  float I = pow(1.0 - h, 2.8);
  vec3 ln = normalize(vec3(n.xy, 0.0) + n * 0.3);
  float sd = dot(ln, uSun);
  float sunSide = smoothstep(-0.45, 0.4, sd);
  float ter = exp(-pow((sd - 0.02) / 0.3, 2.0));
  vec3 c = mix(vec3(0.1, 0.32, 1.0), vec3(1.0, 0.5, 0.2), ter * 0.7);
  c = mix(c, vec3(0.65, 0.82, 1.0), pow(1.0 - h, 9.0) * 0.45);
  gl_FragColor = uDark > 0.5 ? vec4(c * I * (0.04 + sunSide) * 1.35, 1.0) : vec4(vec3(0.62, 0.78, 0.95), I * 0.55);
` + '  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}'

/** 256 px tiling fractal value noise, two independent channels. Replaces per-fragment procedural noise (about 40% of the frame on an integrated GPU). */
function noiseTexture(THREE) {
  const S = 256, data = new Uint8Array(S * S * 4)
  for (let ch = 0; ch < 2; ch += 1) {
    const acc = new Float32Array(S * S)
    let amp = 0.5
    for (const cells of [8, 16, 32, 64, 128]) {
      const g = Float32Array.from({ length: cells * cells }, (_, i) => { const h = Math.sin((i + 1) * 12.9898 + (ch * 7 + cells) * 78.233) * 43758.5453; return h - Math.floor(h) })
      for (let y = 0; y < S; y += 1) {
        const fy = (y / S) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = y0 * cells, r1 = ((y0 + 1) % cells) * cells
        for (let x = 0; x < S; x += 1) {
          const fx = (x / S) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells
          const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * sx, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * sx
          acc[y * S + x] += amp * (a + (b - a) * sy)
        }
      }
      amp *= 0.6
    }
    let lo = Infinity, hi = -Infinity
    for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v }
    for (let i = 0; i < acc.length; i += 1) data[i * 4 + ch] = ((acc[i] - lo) / (hi - lo)) * 255
  }
  const t = new THREE.DataTexture(data, S, S)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

export async function createPhotoEarth(THREE, { renderer, U, PRE, END, VERT, group, own }) {
  const loader = new THREE.TextureLoader()
  const load = async (file, srgb) => {
    const t = own(await loader.loadAsync('/textures/earth/' + file))
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.anisotropy = Math.min(4, renderer?.capabilities?.getMaxAnisotropy?.() ?? 8)
    t.wrapS = THREE.RepeatWrapping
    return t
  }
  const [day, night, bc] = await Promise.all([
    load('earth_day_4096.jpg', true), load('earth_night_4096.jpg', true), load('earth_bump_roughness_clouds_4096.jpg', false),
  ])
  const PU = {
    ...U, tDay: { value: day }, tNight: { value: night }, tBC: { value: bc }, tNoise: { value: own(noiseTexture(THREE)) },
    uSunCol: { value: new THREE.Color('#fff1d8') },
  }
  const mesh = (geo, fragmentShader, vertexShader, order, extra) => {
    const m = new THREE.Mesh(own(geo), own(new THREE.ShaderMaterial({ uniforms: PU, vertexShader, fragmentShader, ...extra })))
    m.frustumCulled = false
    m.renderOrder = order
    group.add(m)
    return m
  }
  mesh(new THREE.SphereGeometry(1, 128, 96), EARTH(PRE, END), VERT, 1)
  mesh(new THREE.SphereGeometry(1.006, 128, 96), CLOUD(PRE, END), VERT, 11, { transparent: true, depthWrite: false })
  const shell = mesh(new THREE.SphereGeometry(U.uShell.value, 96, 64), SHELL, SHELL_VERT, 12, { side: THREE.BackSide, transparent: true, depthWrite: false })

  return { setTheme(dark) { shell.material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending } }
}
