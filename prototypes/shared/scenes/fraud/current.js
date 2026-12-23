/**
 * ?fraud=current  "Current": a wide river of small metal flakes meets a thin standing arc of light.
 * Most pass and settle into silver order. A few turn red at the touch and sink. A handful, amber, curl away one by one into a still
 * eddy close to the lens, where a blade of light passes over them; then each finds its side.
 * It stands for a card fraud investigator: a fast model decides the easy payments, a language model reads the uncertain ones.
 *
 * Scene module for shared/gl/harness.js. Every frame is a pure function of ctx.p, ctx.time and the pointer.
 * The flakes: current-river.js. The cards that matter: current-cards.js. Output: current-post.js.
 */
import { createRiver, streamPoint, pause, PATH, ZA, ROW_LEN, HALF } from './current-river.js'
import { createCards, bakeRelief } from './current-cards.js'
import { createPost } from './current-post.js'

const RAD = Math.PI / 180
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const seg = (p, a, b) => clamp((p - a) / (b - a))
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const smooth = (a, b, p) => { const t = seg(p, a, b); return t * t * (3 - 2 * t) }
const bump = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p))

const SPEED = 12 // how far the river moves over the whole scroll
const E = [-0.75, 0.62, 4.6] // the eddy
// Camera keys: p, target x y z, azimuth, elevation (degrees), frame height at the target, screen anchor x y, roll
const WIDE = [
  [0.0, 0.5, 0.35, -3.4, -10, 17, 7.1, 0.69, 0.5, -2],
  [0.26, 0.2, 0.4, -1.6, -13, 15, 6.4, 0.69, 0.5, -2],
  [0.48, -0.60, 0.66, 4.5, -17, 9, 2.0, 0.69, 0.5, -1],
  [0.62, -0.60, 0.64, 4.6, -15, 9, 1.95, 0.69, 0.5, -1],
  [0.82, 0.0, 0.4, 1.2, -13, 15, 5.0, 0.69, 0.5, -2],
  [1.0, 0.3, 0.3, 0.4, -12, 18, 6.8, 0.69, 0.56, -2],
]
const TALL = [
  [0.0, 0.4, 0.3, -3.4, -8, 20, 12, 0.5, 0.3, -2],
  [0.26, 0.2, 0.3, -1.6, -11, 18, 11.5, 0.5, 0.3, -2],
  [0.48, -0.72, 0.62, 4.5, -15, 11, 3.6, 0.5, 0.31, -1],
  [0.62, -0.68, 0.62, 4.6, -13, 11, 3.5, 0.5, 0.31, -1],
  [0.82, 0.0, 0.3, 1.2, -11, 18, 9, 0.53, 0.3, -2],
  [1.0, 0.3, 0.2, 0.2, -10, 21, 12, 0.59, 0.3, -2],
]
/** Cubic Hermite through the keys, so the camera never stops at one. Tangents are flat at both ends. */
function track(keys, p, out) {
  let i = 0
  while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((p - a[0]) / h)
  const slope = (k, c) => (k === 0 || k === keys.length - 1 ? 0 : (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0]))
  const t2 = t * t, t3 = t2 * t
  for (let c = 1; c < a.length; c += 1) out[c] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * slope(i + 1, c)
  return out
}

// The cast. Amber: cross = when it meets the arc, place in the eddy (angle, radius, height), resting pose (tilt, yaw, roll), verdict.
const AMBER = [
  { cross: 0.10, u: -1.5, v: 0.25, a: 2.9, r: 0.62, h: -0.10, pose: [-0.30, 0.42, 0.16], say: 0.64, fate: 0 },
  { cross: 0.13, u: -0.9, v: 0.40, a: 0.9, r: 0.30, h: 0.02, pose: [-0.22, -0.30, -0.10], say: 0.86, fate: 2 },
  { cross: 0.155, u: -1.9, v: 0.1, a: 4.4, r: 0.72, h: 0.26, pose: [-0.55, 0.20, 0.34], say: 0.67, fate: 0 },
  { cross: 0.18, u: -0.4, v: 0.45, a: 5.7, r: 0.70, h: -0.20, pose: [-0.10, -0.62, 0.12], say: 0.70, fate: 1 },
  { cross: 0.205, u: -1.2, v: 0.30, a: 1.9, r: 0.80, h: 0.30, pose: [-0.62, 0.55, -0.28], say: 0.72, fate: 0 },
  { cross: 0.23, u: -1.7, v: 0.35, a: 5.0, r: 1.0, h: 0.42, pose: [0.12, 0.85, 0.05], say: 0.75, fate: 0 },
  { cross: 0.255, u: -0.7, v: 0.20, a: 0.1, r: 1.00, h: 0.20, pose: [-0.35, -0.85, 0.22], say: 0.77, fate: 1 },
]
const REDS = Array.from({ length: 13 }, (_, i) => {
  const h = (k) => { const s = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }
  return { cross: 0.03 + i * 0.068 + h(1) * 0.03, u: lerp(-2.0, 1.4, h(2)), v: lerp(-0.1, 0.45, h(3)), out: h(4), tilt: (h(5) - 0.5) * 2, h: h(6) }
})
const N = AMBER.length + REDS.length

const C = {
  dark: { steel: [0.72, 0.74, 0.78], amber: [0.93, 0.39, 0.065], red: [0.62, 0.030, 0.022], silver: [0.86, 0.87, 0.90] },
  light: { steel: [0.10, 0.10, 0.11], amber: [0.66, 0.30, 0.045], red: [0.52, 0.030, 0.020], silver: [0.16, 0.16, 0.17] },
}

export async function createScene({ THREE, renderer, size, theme }) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1, 0.2, 90)
  const own = []
  const keep = (x) => { own.push(x); return x }

  const river = keep(createRiver(THREE))
  const cards = keep(createCards(THREE, await bakeRelief(THREE), N, river.u.uLeft))
  scene.add(river.shadow, river.mesh, cards.shadow, cards.mesh)

  // ---------------------------------------------------------------- the arc: one ribbon, a hairline in pixels with a soft skirt
  const SEG = 96, ap = [], ai = []
  for (let i = 0; i <= SEG; i += 1) { ap.push(i / SEG, -1, 0, i / SEG, 1, 0); if (i < SEG) ai.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
  const arcGeo = keep(new THREE.BufferGeometry())
  arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3))
  arcGeo.setIndex(ai)
  const arcMat = keep(new THREE.ShaderMaterial({
    uniforms: { uRes: river.u.uRes, uLeft: river.u.uLeft, uT: river.u.uT, uAmp: { value: 0 }, uBase: { value: 0.1 }, uLight: river.u.uLight, uFocus: river.u.uFocus, uAp: river.u.uAp, uCocMax: river.u.uCocMax, uHit: { value: new THREE.Vector4() }, uHitCol: { value: new THREE.Color() } },
    vertexShader: `uniform vec2 uRes; uniform float uFocus, uAp, uCocMax; uniform vec2 uLeft; varying vec2 vAt; varying float vCore, vDim;
      ${PATH}
      vec3 at(float t) { vec3 C, T, B, N; pathFrame(${ZA.toFixed(1)}, C, T, B, N); float a = (t * 1.30 - 0.15) * 3.14159265; return C + B * cos(a) * ${(HALF * 1.16).toFixed(2)} + N * (sin(a) * 1.75 - 0.05); }
      void main() {
        vec4 c0 = projectionMatrix * viewMatrix * vec4(at(position.x), 1.0), c1 = projectionMatrix * viewMatrix * vec4(at(position.x + 0.004), 1.0);
        vec2 d = normalize((c1.xy / c1.w - c0.xy / c0.w) * uRes), n = vec2(-d.y, d.x);
        float coc = min(uAp * abs(c0.w - uFocus) / (c0.w * uFocus), uCocMax);
        float w = uRes.y * 0.014 + coc * 1.5; vCore = (uRes.y * 0.00085 + coc * 0.75) / w;
        vAt = vec2(position.x, position.y);
        vDim = uRes.y * 0.0011 / (uRes.y * 0.0011 + coc * 0.75) * smoothstep(uLeft.x - 0.1, uLeft.y + 0.1, c0.x / c0.w);
        gl_Position = vec4(c0.xy + n * position.y * w * 2.0 / uRes * c0.w, c0.zw);
      }`,
    fragmentShader: `uniform float uAmp, uBase, uT, uLight; uniform vec4 uHit; uniform vec3 uHitCol; varying vec2 vAt; varying float vCore, vDim;
      void main() {
        float y = vAt.y / vCore, core = exp(-y * y), skirt = pow(max(0.0, 1.0 - abs(vAt.y)), 3.0);
        float ends = smoothstep(0.0, 0.14, vAt.x) * smoothstep(1.0, 0.86, vAt.x) * vDim;
        // light gathers low, where the river goes through, and drifts along the line
        float low = pow(abs(vAt.x - 0.5) * 2.0, 2.0);
        float run = 0.5 + 0.5 * sin(vAt.x * 9.0 - uT * 0.35) * sin(vAt.x * 4.3 + uT * 0.21 + 1.0);
        float lit = uBase + uAmp * (0.25 + 0.55 * run + 0.9 * low);
        float hit = uHit.y * exp(-pow((vAt.x - uHit.x) * 13.0, 2.0));
                vec3 col = vec3(1.0, 0.95, 0.88) * lit * (core * 1.5 + skirt * 0.07) + uHitCol * hit * (core * 1.6 + skirt * 0.25);
        if (uLight > 0.5) { float k = clamp((lit * 0.7 + hit) * core, 0.0, 0.9) * ends; gl_FragColor = vec4(mix(vec3(0.05, 0.045, 0.04), vec3(0.50, 0.22, 0.03), clamp(uAmp * run + hit, 0.0, 1.0)) * k, k); }
        else gl_FragColor = vec4(col * ends, 0.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }))
  const arc = new THREE.Mesh(arcGeo, arcMat)
  arc.frustumCulled = false; arc.renderOrder = 3
  scene.add(arc)

  // ---------------------------------------------------------------- the blade: a sheet of light seen almost edge on
  const bladeMat = keep(new THREE.ShaderMaterial({
    uniforms: { uAmp: { value: 0 }, uLight: river.u.uLight },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uAmp, uLight; // on paper the same sheet is a pale ochre wash
      void main() {
        float y = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
        float x = smoothstep(0.0, 0.30, vUv.x) * smoothstep(1.0, 0.70, vUv.x);
        float a = uAmp * y * x;
        gl_FragColor = uLight > 0.5 ? vec4(vec3(0.62, 0.33, 0.09) * a * 0.42, a * 0.42) : vec4(vec3(1.0, 0.90, 0.76) * a * 0.30, 0.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }))
  const blade = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.1, 2.1)), bladeMat)
  blade.frustumCulled = false; blade.renderOrder = 5
  scene.add(blade)

  const post = keep(createPost(THREE))

  // ---------------------------------------------------------------- theme
  const back = new THREE.Color()
  let name = 'dark'
  function setTheme(next) {
    name = next === 'light' ? 'light' : 'dark'
    const dark = name === 'dark'
    back.set(dark ? '#08080a' : '#e8e6db')
    river.u.uLight.value = cards.u.uLight.value = dark ? 0 : 1
    river.shadow.visible = cards.shadow.visible = !dark
  }

  // ---------------------------------------------------------------- camera
  let aspect = 1, pxH = 900
  function resize(w, h, dpr = 1) {
    aspect = w / h
    pxH = h * dpr
    river.u.uRes.value.set(w * dpr, h * dpr)
    if (aspect > 1.3) river.u.uLeft.value.set(-0.30, 0.16)
    else river.u.uLeft.value.set(-3, -2.9)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
  const wide = [], tall = [], cam = []
  const T = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  const TAN = Math.tan(13 * RAD)
  function aim(p, sx, sy) {
    track(WIDE, p, wide)
    track(TALL, p, tall)
    const k = smooth(0.75, 1.45, aspect)
    for (let c = 1; c < wide.length; c += 1) cam[c] = lerp(tall[c], wide[c], k)
    const [, tx, ty, tz, az, el, H, ax, ay, roll] = cam
    const a = (az + sx * 1.4) * RAD, e = (el - sy * 1.0) * RAD, dist = H / (2 * TAN)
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
    // focus rides with the cards while they matter, and with the river before and after
    tmp.set(E[0], E[1], E[2]).sub(camera.position)
    const focus = lerp(dist, -tmp.dot(dir), bump(p, 0.3, 0.44, 0.8, 0.96))
    const s = pxH / 900
    for (const u of [river.u, cards.u]) { u.uFocus.value = focus; u.uAp.value = lerp(70, 210, smooth(5, 2.2, H)) * s; u.uCocMax.value = 26 * s }
    river.u.uFar.value = Math.max(15, dist)
    river.u.uSize.value = lerp(1.3, 1, k)
    cards.u.uPxh.value = (2 * TAN) / pxH
  }

  // ---------------------------------------------------------------- the cards
  const pos = new THREE.Vector3(), eddy = new THREE.Vector3(), tmp = new THREE.Vector3(), eul = new THREE.Euler(), q = new THREE.Quaternion(), qs = new THREE.Quaternion(), q2 = new THREE.Quaternion()
  const bladeAt = new THREE.Vector3()
  const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2, 'YXZ'))
  const col = [0, 0, 0], order = Array.from({ length: N }, (_, i) => i), depth = new Float32Array(N)
  const st = Array.from({ length: N }, () => new Float32Array(16))
  const mix3 = (a, b, t) => { for (let i = 0; i < 3; i += 1) col[i] = lerp(a[i], b[i], t) }
  function put(i, scale, alpha, wear, touch, light) {
    const s = st[i]
    s[0] = pos.x; s[1] = pos.y; s[2] = pos.z; s[3] = scale
    s[4] = q.x; s[5] = q.y; s[6] = q.z; s[7] = q.w
    s[8] = col[0]; s[9] = col[1]; s[10] = col[2]; s[11] = alpha
    s[12] = wear; s[13] = scale; s[14] = touch; s[15] = light
    depth[i] = dir.dot(pos)
  }
  const nearer = (a, b) => depth[a] - depth[b]

  function cast(p, time) {
    const pal = C[name]
    let hx = 0, hy = 0, hr = 0
    for (let i = 0; i < AMBER.length; i += 1) {
      const m = AMBER[i], z = ZA + (p - m.cross) * SPEED
      const w = ease(seg(p, m.cross + 0.01, m.cross + 0.25)), read = smooth(m.cross - 0.004, m.cross + 0.02, p)
      streamPoint(Math.min(z, ZA + 4), m.u, m.v, pos)
      // the curl: the ring is wide and turned back at first, and closes as the card arrives
      const an = m.a + p * 1.5 + time * 0.045 - 2.7 * (1 - w), r = m.r * (1 + 1.6 * (1 - w))
      eddy.set(E[0] + Math.cos(an) * r * 0.62, E[1] + m.h * 0.95 + Math.sin(time * 0.5 + m.a * 3) * 0.012, E[2] + Math.sin(an) * r * 1.0)
      pos.lerp(eddy, w)
      pos.y += Math.sin(w * Math.PI) * 0.35
      eul.set(m.pose[0] + 0.05 * Math.sin(time * 0.37 + i) + (1 - w) * 1.1, m.pose[1] + 0.07 * Math.sin(time * 0.29 + i * 2.1) + (p - 0.55) * 0.9, m.pose[2], 'YXZ')
      q.setFromEuler(eul)
      qs.copy(FLAT).slerp(q, smooth(0, 0.8, w))
      q.copy(qs)
      let scale = lerp(0.09, 0.27, ease(w)), alpha = smooth(m.cross - 0.05, m.cross - 0.02, p), light = 1, wear = smooth(0.2, 0.7, w)
      mix3(pal.steel, pal.amber, read)
      const touch = bump(p, m.cross - 0.012, m.cross, m.cross + 0.005, m.cross + 0.05)
      if (m.fate === 0) {
        const b = ease(seg(p, m.say, m.say + 0.2))
        streamPoint(E[2] - 1.2 + (p - m.say) * SPEED * 0.9, -HALF * 0.55 + i * 0.11, 0.05, tmp)
        pos.lerp(tmp, b)
        pos.y += Math.sin(b * Math.PI) * 0.18
        q.slerp(FLAT, ease(seg(p, m.say, m.say + 0.17)))
        mix3(pal.amber, pal.silver, smooth(m.say - 0.02, m.say + 0.10, p))
        if (p < m.say - 0.02) mix3(pal.steel, pal.amber, read)
        scale = lerp(scale, 0.075, b)
        alpha = 1 - smooth(m.say + 0.17, m.say + 0.21, p)
      } else if (m.fate === 1) {
        const b = seg(p, m.say, m.say + 0.23)
        pos.y -= 1.9 * b * b; pos.x -= 0.8 * b; pos.z -= 0.5 * b
        q2.setFromEuler(eul.set(-0.9 * b * b, 0.35 * b, 0.55 * b * b, 'YXZ'))
        q.multiply(q2)
        if (p > m.say - 0.03) mix3(pal.amber, pal.red, smooth(m.say - 0.03, m.say + 0.04, p))
        light = name === 'dark' ? 1 - smooth(0.35, 1, b) : 1
        alpha = 1 - smooth(0.6, 1, b); wear = lerp(wear, 0.45, smooth(0, 0.3, b))
      } else {
        // the last one: rises clear of the river and turns in the light
        const b = ease(seg(p, 0.72, 0.97))
        tmp.set(-1.5, 0.98, 3.0)
        pos.lerp(tmp, b)
        q2.setFromEuler(eul.set(-0.34 + 0.10 * Math.sin(time * 0.31), 0.5 * Math.sin(time * 0.23 + 0.7), 0.20, 'YXZ'))
        q.slerp(q2, b)
        scale = lerp(scale, 0.62, b)
        if (p > 0.7) mix3(pal.amber, pal.silver, 0.62 * b)
      }
      if (touch > hy) { hy = touch; hx = m.u; hr = 0 }
      put(i, scale, alpha, wear, touch * 1.1, light)
    }
    for (let i = 0; i < REDS.length; i += 1) {
      const m = REDS[i], z = ZA + (p - m.cross) * SPEED, b = seg(p, m.cross, m.cross + 0.26), e = b * b * (1.6 - 0.6 * b)
      streamPoint(Math.min(z, ZA) + (z > ZA ? (z - ZA) * 0.45 : 0), m.u, m.v, pos)
      pos.x -= e * lerp(0.7, 1.7, m.out); pos.y += Math.sin(Math.min(1, b * 2.2) * Math.PI) * 0.16 - e * 2.3
      q.copy(FLAT)
      q2.setFromEuler(eul.set(b * (1.4 + m.tilt), b * 1.2 * m.tilt, b * 0.9, 'YXZ'))
      q.multiply(q2)
      const touch = bump(p, m.cross - 0.012, m.cross, m.cross + 0.005, m.cross + 0.05)
      mix3(pal.steel, pal.red, smooth(m.cross - 0.004, m.cross + 0.012, p))
      put(AMBER.length + i, lerp(0.09, 0.16, smooth(0, 0.4, b)), (1 - smooth(0.72, 1, b)) * smooth(m.cross - 0.05, m.cross - 0.02, p), 0.3, 0.12 + touch * 0.9, name === 'dark' ? 0.42 * (1 - smooth(0.3, 0.95, b)) : 1)
      if (touch > hy) { hy = touch; hx = m.u; hr = 1 }
    }
    order.sort(nearer)
    const { pos: aP, quat: aQ, col: aC, mix: aM } = cards.attrs
    for (let k = 0; k < N; k += 1) {
      const s = st[order[k]], o = k * 4
      for (let j = 0; j < 4; j += 1) { aP.array[o + j] = s[j]; aQ.array[o + j] = s[4 + j]; aC.array[o + j] = s[8 + j]; aM.array[o + j] = s[12 + j] }
    }
    aP.needsUpdate = aQ.needsUpdate = aC.needsUpdate = aM.needsUpdate = true
    // a red or amber touch runs up the nearer leg of the arc (B points right, so u < 0 is the left leg, t near 1)
    const h = arcMat.uniforms
    h.uHit.value.set(hx < 0 ? 0.90 : 0.10, hy, 0, 0)
    const c = hr ? C.dark.red : C.dark.amber
    h.uHitCol.value.setRGB(c[0], c[1], c[2])
  }

  // ---------------------------------------------------------------- frame
  function update(ctx) {
    const p = ctx.reduced ? 1 : clamp(ctx.p), time = ctx.reduced ? 9 : ctx.time, dark = name === 'dark'
    aim(p, ctx.reduced ? 0 : ctx.pointer.sx, ctx.reduced ? 0 : ctx.pointer.sy)
    const u = river.u
    u.uFlow.value = (p * SPEED + time * 0.16) / ROW_LEN
    u.uT.value = time + 1.6 + p * 4.5
    u.uFront.value = lerp(ZA - 0.5, 15, ease(seg(p, 0.02, 0.62)))
    u.uCalm.value = lerp(0.86, 0.55, smooth(0.4, 1, p))
    const touched = smooth(0.0, 0.2, p) * (1 - 0.45 * smooth(0.75, 1, p))
    u.uTouch.value = (0.05 + 0.75 * touched) * (dark ? 1 : 0)
    arcMat.uniforms.uBase.value = dark ? 0.06 : 0.38
    arcMat.uniforms.uAmp.value = touched * 0.62
    cast(p, time)
    const sweep = lerp(-0.85, 0.85, seg(p, 0.41, 0.68)), on = bump(p, 0.39, 0.45, 0.63, 0.69)
    // the sheet stands a few degrees off the line of sight, so it reads as a thin shaft and as one line across the cards
    const base = Math.atan2(dir.x, dir.z)
    bladeAt.set(E[0] + Math.cos(base) * sweep, E[1] + 0.05, E[2] - Math.sin(base) * sweep)
    const yaw = Math.atan2(camera.position.x - bladeAt.x, camera.position.z - bladeAt.z) + 0.018, nx = Math.cos(yaw), nz = -Math.sin(yaw)
    blade.position.copy(bladeAt)
    blade.rotation.set(0, yaw + Math.PI / 2, 0)
    bladeMat.uniforms.uAmp.value = on
    cards.u.uBlade.value.set(nx, nz, on * (dark ? 1 : 0.8), bladeAt.x * nx + bladeAt.z * nz)
    cards.u.uKey.value = lerp(1, 0.55, on)
  }

  function render(rend, ctx, target) {
    const time = ctx.reduced ? 0 : ctx.time, dark = name === 'dark'
    post.render(rend, scene, camera, target ?? null, { time, back, paper: !dark, exposure: dark ? (aspect < 0.8 ? 1.5 : 1.12) : 0.9, bloom: 0.35, grain: dark ? 0.07 : 0.03 })
  }

  setTheme(theme)
  resize(size.w, size.h, size.dpr)
  update({ p: 0.5, time: 0, pointer: { sx: 0, sy: 0 } })
  await post.warm(renderer, scene, camera)
  await pause()
  // first use uploads buffers and the relief: one object per task, then one whole frame of the output passes
  renderer.initTexture(cards.u.tRelief.value)
  const parts = [river.mesh, river.shadow, cards.mesh, cards.shadow, arc, blade], shown = parts.map((o) => o.visible)
  for (const o of parts) o.visible = false
  for (const o of parts) {
    await pause()
    o.visible = true
    renderer.setRenderTarget(post.hdr)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    o.visible = false
  }
  parts.forEach((o, i) => { o.visible = shown[i] })
  await pause()

  return {
    scene, camera, animated: true, update, resize, render, setTheme,
    warm: (rend) => post.warm(rend, scene, camera),
    dispose() { for (const o of own) o.dispose() },
  }
}
