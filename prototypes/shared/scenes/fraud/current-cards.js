/**
 * The few flakes of ?fraud=current that matter, drawn as real cards: one instanced quad each, inside which the fragment shader meets
 * a thin rounded slab. That gives exact edges, thickness and depth of field without MSAA. The relief (chip, blind bars, engraved
 * waves) and the wear are baked once into a small texture: rg = normal, b = wear, a = polish.
 */
import { STUDIO, pause } from './current-river.js'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const box = (x, y, w, h, r) => { const a = Math.abs(x) - w + r, b = Math.abs(y) - h + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r }

/** Card space: x in -0.793..0.793, y in -0.5..0.5. */
export async function bakeRelief(THREE) {
  let t0 = performance.now()
  const breathe = async () => { if (performance.now() - t0 > 24) { await pause(); t0 = performance.now() } }
  const W = 768, H = 484, ht = new Float32Array(W * H), wear = new Float32Array(W * H)
  let seed = 5
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const G = 48, lat = Float32Array.from({ length: G * G }, rnd)
  const noise = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    const at = (a, b) => lat[(b % G) * G + (a % G)]
    return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v
  }
  for (let y = 0; y < H; y += 1) {
    await breathe()
    const cy = ((y + 0.5) / H - 0.5)
    for (let x = 0; x < W; x += 1) {
      const cx = ((x + 0.5) / W - 0.5) * 1.586
      let h = 0
      // engraved waves, the river again in low relief
      const w = cy + 0.10 * Math.sin(cx * 3.1 + 0.6) + 0.035 * Math.sin(cx * 7.3 + cy * 4)
      const field = sm(-0.45, 0.5, cx) * 0.75 + 0.25
      h += 0.12 * field * (0.5 + 0.5 * Math.sin(w * 150))
      // chip: a raised plate with cut contacts
      const kx = cx + 0.50, ky = cy - 0.115, chip = box(kx, ky, 0.115, 0.088, 0.026)
      if (chip < 0.03) {
        const k = sm(0.008, -0.008, chip)
        let cut = Math.min(Math.abs(Math.abs(ky) - 0.03), Math.abs(box(kx, ky, 0.042, 0.05, 0.016)))
        if (Math.abs(kx) < 0.042) cut = Math.abs(box(kx, ky, 0.042, 0.05, 0.016))
        h = h * (1 - k) + k * (0.85 - 0.55 * sm(0.006, 0.002, cut))
      }
      // blind bars where a number would be: no digits
      if (cy > -0.16 && cy < -0.02) for (let g = 0; g < 4; g += 1) {
        const d = box(cx + 0.505 - g * 0.335, cy + 0.09, 0.128, 0.022, 0.022), k = sm(0.011, -0.011, d)
        h = Math.max(h * (1 - k), k * 1.25)
      }
      for (const [bx, bw] of [[-0.42, 0.20], [-0.02, 0.085]]) { const d = box(cx - bx, cy + 0.31, bw, 0.014, 0.014), k = sm(0.008, -0.008, d); h = Math.max(h * (1 - k), k * 0.9) }
      const n = noise(cx * 14 + 20, cy * 14 + 20) * 0.55 + noise(cx * 37 + 20, cy * 37 + 20) * 0.3 + noise(cx * 6 + 9, cy * 90 + 50) * 0.15
      ht[y * W + x] = h + n * 0.05
      wear[y * W + x] = n
    }
  }
  // scratches: they cut the relief and show in the polish
  const scr = new Float32Array(W * H)
  for (let i = 0; i < 70; i += 1) {
    let x = rnd() * W, y = rnd() * H, a = (rnd() - 0.5) * 1.1 + (rnd() > 0.8 ? 1.2 : 0), n = 30 + rnd() * rnd() * 260
    const d = 0.25 + rnd() * 0.75, bend = (rnd() - 0.5) * 0.004
    for (let j = 0; j < n; j += 1) { x += Math.cos(a); y += Math.sin(a); a += bend; const o = (((y | 0) + H) % H) * W + (((x | 0) + W) % W); scr[o] = Math.max(scr[o], d * Math.sin((j / n) * Math.PI)) }
  }
  await pause()
  const out = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y += 1) {
    await breathe()
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x, o = i * 4, xm = i - (x > 0 ? 1 : 0), xp = i + (x < W - 1 ? 1 : 0), ym = y > 0 ? i - W : i, yp = y < H - 1 ? i + W : i
      const gx = (ht[xp] - ht[xm]) * 1.9 - (scr[xp] - scr[xm]) * 0.25, gy = (ht[yp] - ht[ym]) * 1.9 - (scr[yp] - scr[ym]) * 0.25
      out[o] = clamp(0.5 - gx * 0.5) * 255; out[o + 1] = clamp(0.5 - gy * 0.5) * 255
      out[o + 2] = clamp(wear[i] + clamp(ht[i] - 0.95) * 0.5) * 255
      out[o + 3] = clamp(0.75 - 0.5 * wear[i] - 0.45 * scr[i] + 0.2) * 255
    }
  }
  const t = new THREE.DataTexture(out, W, H)
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true
  return t
}

const VERT = /* glsl */ `
attribute vec4 iPos; attribute vec4 iQ; attribute vec4 iCol; attribute vec4 iMix;
uniform float uFocus, uAp, uCocMax, uShadow, uPxh; uniform vec2 uLeft;
varying vec3 vRo, vRd, vW; varying float vPx, vCoc; varying vec4 vQ, vCol, vMix;
vec3 rot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 c = iPos.xyz;
  if (uShadow > 0.5) c += vec3(-0.30, -0.34, -0.30) * (0.35 + iPos.w);
  float d = -(viewMatrix * vec4(c, 1.0)).z, s = max(iPos.w, 1e-4);
  float pxw = d * uPxh; // world size of a pixel at the card
  vCoc = min(uAp * abs(d - uFocus) / (max(d, 0.1) * uFocus), uCocMax * 1.6);
  if (uShadow > 0.5) vCoc = 0.13 * s / pxw + 3.0;
  float R = s * 0.98 + pxw * (vCoc + 1.5);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = c + (right * position.x + up * position.y) * R;
  vec4 qi = vec4(-iQ.xyz, iQ.w);
  vRo = rot(qi, cameraPosition - c) / s;
  vRd = rot(qi, w - cameraPosition) / s;
  vW = c; vQ = iQ; vCol = iCol; vMix = iMix;
  vPx = pxw / s;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  vec4 cc = projectionMatrix * viewMatrix * vec4(iPos.xyz, 1.0);
  vCol.a *= smoothstep(uLeft.x + 0.06, uLeft.x + 0.28, cc.x / cc.w); // keep the copy side quiet
  if (iCol.a < 0.004 || d < 0.2) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tRelief; uniform vec4 uBlade; uniform float uShadow, uLight, uKey;
varying vec3 vRo, vRd, vW; varying float vPx, vCoc; varying vec4 vQ, vCol, vMix;
${STUDIO}
const vec2 HS = vec2(0.793, 0.5); const float RAD = 0.075, TH = 0.017;
vec3 rot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float sd(vec2 p) { vec2 q = abs(p) - HS + RAD; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - RAD; }
void main() {
  vec3 rd = normalize(vRd);
  float rz = abs(rd.z) < 1e-3 ? 1e-3 : rd.z, sg = -sign(rz); // sg: which face looks at us
  vec2 pn = vRo.xy + rd.xy * ((sg * TH - vRo.z) / rz), pf = vRo.xy + rd.xy * ((-sg * TH - vRo.z) / rz);
  vec2 dp = pf - pn; float tc = clamp(-dot(pn, dp) / max(dot(dp, dp), 1e-6), 0.0, 1.0);
  float dn = sd(pn), dd = min(min(dn, sd(pf)), min(sd(pn + dp * tc), sd(pn + dp * 0.5)));
  // distance in the card plane to distance on screen: shrink along the direction the card leans away
  vec2 lean = rd.xy / max(length(rd.xy), 1e-4);
  vec2 g = normalize(vec2(sd(pn + vec2(0.004, 0.0)) - sd(pn - vec2(0.004, 0.0)), sd(pn + vec2(0.0, 0.004)) - sd(pn - vec2(0.0, 0.004))) + 1e-5);
  float fs = sqrt(max(1.0 - dot(g, lean) * dot(g, lean) * (1.0 - rz * rz), 0.0025));
  float soft = vPx * (0.65 + vCoc) / fs;
  float a = smoothstep(soft, -soft, dd + (vCoc > 1.5 ? 0.0 : 0.0)) * vCol.a;
  if (a < 0.002) discard;
  if (uShadow > 0.5) { a *= 0.30; gl_FragColor = vec4(vec3(0.10, 0.075, 0.045) * a, a); return; }

  float face = max(smoothstep(vPx / fs, -vPx / fs, dn), smoothstep(1.0, 4.0, vCoc));
  vec2 cuv = vec2(pn.x * sg, pn.y);
  float blur = log2(1.0 + vCoc * 0.3);
  vec4 tx = texture2D(tRelief, vec2(cuv.x / 1.586 + 0.5, pn.y + 0.5), blur);
  vec2 bump = (tx.rg - 0.5) * 2.0;
  float in_ = -dn;
  float stripe = 0.0;
  if (sg < 0.0) { bump *= 0.18; stripe = smoothstep(0.012, 0.0, abs(pn.y - 0.27) - 0.105); }
  // turned edge
  float eW = vPx / fs; // a pixel, in card units, across the nearest edge
  float bev = smoothstep(max(0.030, 3.5 * eW), 0.004, in_) * (1.0 - smoothstep(1.0, 4.0, vCoc));
  vec3 nl = normalize(vec3(vec2(bump.x * sg, bump.y) * 1.15 + g * bev * 0.75 + pn * vec2(0.30, 0.22) * sg, sg)); // a little bowed, so light grades across it
  vec3 wall = normalize(vec3(g, sg * 0.15));
  nl = normalize(mix(wall, nl, face));
  vec3 n = rot(vQ, nl), V = -rot(vQ, rd);
  float wearLine = smoothstep(0.036, 0.0, in_ + (0.50 - tx.b) * 0.075);
  float worn = clamp(max(wearLine, smoothstep(0.80, 0.98, tx.b) * 0.8), 0.0, 1.0) * vMix.x;
  worn = mix(vMix.x * 0.8, worn, face);
  vec3 bare = mix(uLight > 0.5 ? vec3(0.34, 0.30, 0.26) : vec3(0.93, 0.90, 0.86), vCol.rgb, 0.25);
  vec3 F0 = mix(vCol.rgb, bare, worn * (uLight > 0.5 ? 0.45 : 0.85));
  F0 = mix(F0, vec3(0.035), stripe * 0.9);
  float rough = mix(0.30, 0.12, tx.a) + 0.10 * (1.0 - tx.a);
  float rim = 1.0 - smoothstep(1.0, 4.5, in_ / eW); // a glint thinner than a pixel would crawl, so the rim is kept dull
  rough = mix(rough, 0.75, rim);
  vec3 R = reflect(-V, n);
  float nv = clamp(dot(n, V), 0.0, 1.0);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0) * 0.5;
  vec3 col = F * studio(R, rough) * uKey;
  col += F0 * vec3(0.62, 0.58, 0.54) * pow(0.5 + 0.5 * dot(R, normalize(vec3(0.42, 0.72, 0.50))), 12.0) * uKey; // a big dim card in front
  float key = clamp(dot(n, normalize(vec3(0.62, 0.55, -0.1))), 0.0, 1.0), fill = clamp(dot(n, normalize(vec3(-0.3, 0.4, 0.85))), 0.0, 1.0);
  col += F0 * (0.10 * key + 0.035 * fill + 0.006) * uKey;
  // the blade: an upright sheet of light, normal (x, y) and offset w, raking across the relief from above
  vec3 wp = vW + rot(vQ, vec3(pn, sg * TH)) * vMix.y;
  float bd = wp.x * uBlade.x + wp.z * uBlade.y - uBlade.w;
  float w0 = 0.0085 + vPx * vMix.y * (0.6 + vCoc * 0.6);
  float core = exp(-bd * bd / (w0 * w0)) * 0.0085 / w0, wash = exp(-abs(bd) / 0.075);
  vec3 Lb = normalize(vec3(bd > 0.0 ? -0.45 : 0.45, 0.75, 0.55));
  float rake = pow(clamp(dot(n, normalize(Lb + V)), 0.0, 1.0), 26.0) * 1.7 + 0.30 * clamp(dot(n, Lb), 0.0, 1.0);
  col += uBlade.z * (mix(vec3(1.0, 0.95, 0.88), F0, 0.45) * core * 3.4 + F0 * vec3(1.0, 0.95, 0.9) * wash * rake * 1.7);
  col += F0 * vMix.z; // touch of the arc
  if (uLight > 0.5) col = col * 0.95 + F0 * (0.07 + 0.72 * pow(clamp(0.5 + 0.5 * dot(n, normalize(vec3(0.35, 0.85, 0.40))), 0.0, 1.0), 3.0));
  col = mix(col, min(col, vec3(0.42)), rim);
  col *= vMix.w;
  gl_FragColor = vec4(col * a, a);
}`

export function createCards(THREE, relief, count, uLeft) {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  geo.instanceCount = count
  const at = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a }
  const attrs = { pos: at('iPos'), quat: at('iQ'), col: at('iCol'), mix: at('iMix') } // xyz scale | quaternion | colour, opacity | wear, scale, touch, light
  const u = { uLeft, uFocus: { value: 10 }, uAp: { value: 60 }, uCocMax: { value: 26 }, uPxh: { value: 0.001 }, uBlade: { value: new THREE.Vector4() }, uLight: { value: 0 }, uKey: { value: 1 }, tRelief: { value: relief } }
  const make = (shadow) => new THREE.ShaderMaterial({
    uniforms: { ...u, uShadow: { value: shadow ? 1 : 0 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  const mesh = new THREE.Mesh(geo, make(false)), shadow = new THREE.Mesh(geo, make(true))
  mesh.frustumCulled = shadow.frustumCulled = false
  mesh.renderOrder = 6; shadow.renderOrder = 4
  return { mesh, shadow, attrs, u, dispose() { geo.dispose(); mesh.material.dispose(); shadow.material.dispose(); relief.dispose() } }
}
