/**
 * Studio, metal and light of ?sql=loop-machine. One material shades every metal part (palette index aM). There are no three.js lights and no
 * shadow map: a soft key, a warm rim, the bead and the signal lamp are lobes in the shader, and the four decks shade and hide each other
 * analytically (they are discs), both from the lights and in the reflections of the studio.
 */
import { R, TH, HOLE, DECK_Z, Y } from './loop-machine-path.js'
import { FLOOR } from './loop-machine-parts.js'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

// Softboxes: longitude (0 = viewer, 90 = right), latitude, half width, half height, softness (degrees), r, g, b
const STUDIO = {
  dark: {
    base: [0.006, 0.0065, 0.008],
    boxes: [
      [62, 44, 24, 26, 14, 4.4, 4.15, 3.8], // the large key, upper right
      [205, 26, 62, 16, 26, 0.62, 0.6, 0.6], // what the deck tops look into
      [233, 2, 8, 22, 7, 4.8, 2.4, 1.0], // thin warm rim, behind left
      [-72, 26, 5, 34, 6, 1.1, 1.3, 1.6], // cool edge on the left of the cylinders
      [52, -14, 16, 26, 14, 0.62, 0.54, 0.46], // a low card that shapes the deck edges
      [20, -34, 60, 16, 18, 0.1, 0.075, 0.055],
    ],
  },
  light: {
    base: [0.4, 0.395, 0.38],
    boxes: [
      [62, 52, 34, 22, 14, 3.4, 3.35, 3.2],
      [200, 30, 70, 20, 26, 1.15, 1.13, 1.08],
      [-60, 12, 15, 46, 10, -0.36, -0.355, -0.34], // black flags draw the edges
      [128, 4, 12, 44, 9, -0.36, -0.355, -0.34],
      [20, -50, 180, 26, 16, 0.42, 0.4, 0.35],
    ],
  },
}
export function makeStudio(THREE, name) {
  const { base, boxes } = STUDIO[name], W = 256, H = 128, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat
  const cols = boxes.map(([bx, , bw, , s]) => Float32Array.from({ length: W }, (_, x) => 1 - smooth(bw - s, bw + s, Math.abs(((90 - (((x + 0.5) / W) * 360 - 180) - bx + 900) % 360) - 180))))
  const rows = boxes.map(([, by, , bh, s]) => Float32Array.from({ length: H }, (_, y) => 1 - smooth(bh - s, bh + s, Math.abs(((y + 0.5) / H - 0.5) * 180 - by))))
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) for (let c = 0; c < 4; c += 1) {
    let v = c < 3 ? base[c] : 1
    if (c < 3) for (let i = 0; i < boxes.length; i += 1) v += boxes[i][5 + c] * cols[i][x] * rows[i][y]
    data[(y * W + x) * 4 + c] = half(Math.max(0, v))
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

// body, cut edge, brass, steel, dark steel, jewel: colour and roughness
const PALETTE = {
  dark: [[0x2a2c31, 0.4], [0xc9cbd0, 0.2], [0xd79a4c, 0.27], [0xaeb4bc, 0.22], [0x4a4d54, 0.34], [0x8a4a1c, 0.08], [0x74777e, 0.3]],
  light: [[0xa9aaab, 0.36], [0xe4e4e2, 0.18], [0xc19250, 0.27], [0x8f9296, 0.2], [0x5d5f63, 0.32], [0x7a4318, 0.08], [0x7d8084, 0.3]],
}

const COMMON = /* glsl */ `
uniform vec4 uDeck[4]; // centre x, top y, centre z
uniform vec3 uKeyD;
// 1 = open, 0 = a deck is in the way along the ray
float openTo(vec3 P, vec3 D, float soft) {
  float o = 1.0;
  float dy = abs(D.y) < 0.02 ? (D.y < 0.0 ? -0.02 : 0.02) : D.y;
  for (int i = 0; i < 4; i++) {
    float t = (uDeck[i].y - (dy > 0.0 ? ${TH.toFixed(3)} : 0.0) - P.y) / dy;
    if (t > 0.015) {
      vec2 q = P.xz + D.xz * t;
      float w = soft * (0.06 + t);
      float k = smoothstep(${R.toFixed(2)} + w, ${R.toFixed(2)} - w, length(q - uDeck[i].xz));
      if (i < 3) k *= smoothstep(${HOLE.toFixed(2)} - w - 0.02, ${HOLE.toFixed(2)} + w, length(q));
      o *= 1.0 - k;
    }
  }
  return o;
}
// 1 = P and Q see each other past the decks
float sees(vec3 P, vec3 Q) {
  float o = 1.0, dy = Q.y - P.y;
  for (int i = 0; i < 4; i++) {
    float t = (uDeck[i].y - ${(TH / 2).toFixed(3)} - P.y) / (abs(dy) < 1e-3 ? 1e-3 : dy);
    if (t > 0.0 && t < 1.0) {
      vec2 q = mix(P.xz, Q.xz, t);
      float k = smoothstep(${(R + 0.06).toFixed(2)}, ${(R - 0.06).toFixed(2)}, length(q - uDeck[i].xz));
      if (i < 3) k *= smoothstep(${(HOLE - 0.12).toFixed(2)}, ${(HOLE + 0.1).toFixed(2)}, length(q));
      o *= 1.0 - k;
    }
  }
  return o;
}`

export function makeMetal(THREE, atlas) {
  const u = {
    uDeck: { value: Y.map((y) => new THREE.Vector4(0, y, DECK_Z, 0)) }, uKeyD: { value: new THREE.Vector3(0.68, 0.7, -0.05).normalize() },
    uKeyC: { value: new THREE.Color() }, uRimD: { value: new THREE.Vector3(-0.62, 0.3, -0.72).normalize() }, uRimC: { value: new THREE.Color() },
    uBeadP: { value: new THREE.Vector3() }, uBeadC: { value: new THREE.Color() }, uLampP: { value: new THREE.Vector3() }, uLampC: { value: new THREE.Color() },
    uPal: { value: PALETTE.dark.map(() => new THREE.Vector4()) }, uAtlas: { value: atlas }, uText: { value: new THREE.Vector4() }, uTextC: { value: new THREE.Color() },
    uFocus: { value: new THREE.Vector4(0, 0, 0, 0) }, uSelf: { value: new THREE.Color() }, uPool: { value: 1 }, uShade: { value: 0.08 }, uLine: { value: 0 },
  }
  const patch = (isBead) => (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float aM; attribute vec3 aG; varying float vM; varying vec3 vG; varying vec3 vW; varying vec3 vL; varying vec2 vAt; varying vec2 vTx;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wp4 = vec4(transformed, 1.0); vec3 gx = vec3(1.0, 0.0, 0.0);
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4; gx = mat3(instanceMatrix) * gx;
      #endif
      vW = (modelMatrix * wp4).xyz; gx = normalize(mat3(modelMatrix) * gx);
      vL = position; vM = aM; vG = aG; vAt = uv; vTx = gx.xz;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vM; varying vec3 vG; varying vec3 vW; varying vec3 vL; varying vec2 vAt; varying vec2 vTx;
      uniform vec3 uKeyC; uniform vec3 uRimD; uniform vec3 uRimC; uniform vec3 uBeadP; uniform vec3 uBeadC; uniform vec3 uLampP; uniform vec3 uLampC;
      uniform vec4 uPal[7]; uniform sampler2D uAtlas; uniform vec4 uText; uniform vec3 uTextC; uniform vec4 uFocus; uniform vec3 uSelf; uniform float uPool; uniform float uShade; uniform float uLine;
      ${COMMON}
      float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 12.9898) * 43758.5453), fract(sin((i + 1.0) * 12.9898) * 43758.5453), f); }
      vec3 gT; vec3 gB; float gA; float gR;
      // turned or brushed faces: long across the grooves, tight along them. Plain faces: an ordinary round lobe
      float lobe(vec3 N, vec3 V, vec3 L, float widen) {
        float nl = dot(N, L); if (nl <= 0.0) return 0.0;
        vec3 H = normalize(L + V);
        float nh = max(dot(N, H), 0.0), lh = max(dot(L, H), 0.0), r = gR + widen, a = r * r;
        float at = mix(a, 0.055 + widen * 0.3, gA), ab = mix(a, 0.36 + widen, gA), x = dot(gT, H) / at, y = dot(gB, H) / ab, d = x * x + y * y + nh * nh;
        return nl * 0.25 / (3.1416 * at * ab * d * d * (0.15 + 0.85 * lh * lh));
      }`)
      .replace('#include <roughnessmap_fragment>', `
        int mi = int(vM + 0.5); vec4 pal = uPal[mi];
        vec4 tx = texture2D(uAtlas, vAt);
        ${isBead ? 'pal = vec4(0.30, 0.31, 0.33, 0.14);' : ''}
        float roughnessFactor = pal.a;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vec3(1.0);')
      .replace('#include <lights_physical_fragment>', `
        if (mi == 6) { float e = length(vL.xz - vG.xy); pal.rgb *= mix(0.05, 0.8, smoothstep(0.6, 0.475, e)) + 1.2 * smoothstep(0.489, 0.481, e); } // each leaf darkens under its neighbour
        diffuseColor.rgb = pal.rgb;
        vec3 wN = normalize(transformNormalByInverseViewMatrix(normal, viewMatrix)), wV = normalize(cameraPosition - vW);
        gA = 0.0; gR = pal.a; gT = normalize(cross(wN, abs(wN.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))); float grain = 1.0;
        if (vG.z > 0.5) {
          vec2 q = vL.xz - vG.xy, t = vG.z > 1.5 ? vG.xy : normalize(vec2(-q.y, q.x) + 1e-5);
          float s = vG.z > 1.5 ? dot(q, vec2(-vG.y, vG.x)) : length(q);
          gA = 1.0;
          gT = normalize(vec3(t.x * vTx.x - t.y * vTx.y, 0.0, t.x * vTx.y + t.y * vTx.x)); // the part may be turned about y
          float w = fwidth(s);
          grain += (n1(s * 95.0) - 0.5) * 0.42 * smoothstep(0.016, 0.003, w) + (n1(s * 21.0) - 0.5) * 0.24;
        }
        gB = cross(wN, gT);
        #include <lights_physical_fragment>`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        vec3 F0 = pal.rgb;
        float ao = tx.r;
        float key = openTo(vW, uKeyD, 0.2) * mix(0.25, 1.0, ao);
        vec3 toB = uBeadP - vW, toL = uLampP - vW; float dB = length(toB), dL = length(toL);
        vec3 spec = uKeyC * key * lobe(wN, wV, uKeyD, 0.06) + uRimC * (1.0 - 0.65 * gA) * lobe(wN, wV, uRimD, 0.04);
        vec3 bL = toB / dB, lL = toL / dL;
        float fB = ${isBead ? '0.0' : 'smoothstep(3.6, 2.4, dB) / (dB * dB + 0.09)'}, fL = smoothstep(3.0, 1.8, dL) / (dL * dL + 0.05);
        // the two small lights only cost anything near them
        if (fB > 0.0) { fB *= sees(vW, uBeadP); spec += uBeadC * fB * lobe(wN, wV, bL, 0.1) * mix(0.5, 1.0, ao); }
        if (fL * (uLampC.r + uLampC.g) > 0.001) { fL *= sees(vW, uLampP); spec += uLampC * fL * lobe(wN, wV, lL, 0.14); }
        reflectedLight.directSpecular += min(F0 * spec * grain, vec3(3.2));
        // a little body to the finish, so the two small lights leave a pool and not only a glint
        vec3 pool = uBeadC * fB * max(dot(wN, bL) * 0.85 + 0.15, 0.0) + uLampC * fL * 1.6 * max(dot(wN, lL) * 0.8 + 0.2, 0.0);
        reflectedLight.directDiffuse += (F0 * 0.5 + 0.02) * pool * uPool * mix(0.35, 1.0, ao);`)
      .replace('#include <lights_fragment_maps>', `
        vec3 vB = normalize((viewMatrix * vec4(gB, 0.0)).xyz);
        if (gA > 0.5) radiance = (getIBLRadiance(geometryViewDir, normalize(normal + vB * 0.16), 0.3) + getIBLRadiance(geometryViewDir, normalize(normal - vB * 0.16), 0.3)) * 0.5;
        else radiance = getIBLRadiance(geometryViewDir, normal, material.roughness);
        vec3 rd = reflect(-wV, wN);
        float seen = openTo(vW, rd, 0.05 + material.roughness * 0.5);
        if (rd.y < 0.0) seen *= mix(1.0, smoothstep(0.0, 1.2, vW.y - (${FLOOR.toFixed(3)}) + 0.35), -rd.y);
        radiance *= mix(mi == 2 ? max(uShade, 0.22) : uShade, 1.0, seen) * mix(0.18, 1.0, ao) * grain;`)
      .replace('#include <lights_fragment_end>', 'reflectedLight.indirectSpecular += radiance * (F0 * material.dfg.x + material.dfg.y);')
      .replace('#include <opaque_fragment>', `
        if (mi == 0) {
          outgoingLight = mix(outgoingLight, outgoingLight * 0.4 + uTextC * uLine * mix(0.3, 1.0, key), tx.g * (1.0 - step(0.5, tx.b)) * 0.8);
          float lit = vW.y > ${((Y[0] + Y[1]) / 2).toFixed(2)} ? uText.x : vW.y > ${((Y[1] + Y[2]) / 2).toFixed(2)} ? uText.y : vW.y > ${((Y[2] + Y[3]) / 2).toFixed(2)} ? uText.z : uText.w;
          if (vAt.y < 0.0725) outgoingLight = mix(outgoingLight, uTextC * lit, tx.b);
        }
        ${isBead ? `
        float eq = abs(vL.y);
        outgoingLight *= smoothstep(0.012, 0.03, eq) * 0.9 + 0.1;
        outgoingLight += uSelf * (smoothstep(0.017, 0.009, eq) + 0.12 * exp(-eq * eq * 700.0) + 0.9 * smoothstep(0.03, 0.022, length(vL.xz)));` : ''}
        outgoingLight *= mix(1.0, mix(0.16, 1.0, exp(-pow(distance(vW, uFocus.xyz) / 2.3, 2.0))), uFocus.w);
        #include <opaque_fragment>`)
  }
  const make = (isBead) => {
    const m = new THREE.MeshStandardMaterial({ metalness: 1 })
    m.onBeforeCompile = patch(isBead)
    m.customProgramCacheKey = () => `loop-machine-${isBead}`
    return m
  }
  const col = new THREE.Color()
  function setTheme(name) {
    PALETTE[name].forEach(([c, r], i) => { col.set(c); u.uPal.value[i].set(col.r, col.g, col.b, r) })
  }
  return { u, metal: make(false), beadMetal: make(true), setTheme }
}

/** Jewels and light rings: lit from inside, a little brighter toward the viewer, one window reflection. */
export const gemMaterial = (THREE) => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color() }, uGloss: { value: 0.5 } },
  vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
  fragmentShader: `uniform vec3 uColor; uniform float uGloss; varying vec3 vN; varying vec3 vV;
    void main() { vec3 n = normalize(vN), v = normalize(vV); float f = clamp(dot(n, v), 0.0, 1.0);
      vec3 h = normalize(v + normalize(vec3(0.55, 0.8, 0.3)));
      gl_FragColor = vec4(uColor * (0.35 + 0.65 * f * f) + uGloss * (pow(max(dot(n, h), 0.0), 90.0) * 1.6 + 0.05 * pow(1.0 - f, 3.0)), 1.0); }`,
})

/** The table: a dim pool of light with the stack's shadow in it, or only the contact shadow on paper. */
export const floorMaterial = (THREE, u) => new THREE.ShaderMaterial({
  uniforms: { uDeck: u.uDeck, uKeyD: u.uKeyD, uDark: { value: 1 }, uInk: { value: new THREE.Color() }, uAmp: { value: 1 } },
  vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `varying vec3 vW; uniform float uDark; uniform vec3 uInk; uniform float uAmp; ${COMMON}
    void main() {
      float d = length((vW.xz - vec2(0.0, ${DECK_Z.toFixed(1)}))), m = length(vW.xz - vec2(2.98, -0.14));
      float contact = smoothstep(2.35, 1.5, d) * 0.8, foot = smoothstep(0.62, 0.36, m) * 0.7;
      float shade = 1.0 - (1.0 - contact) * (1.0 - foot);
      if (uDark > 0.5) {
        float pool = exp(-pow(length((vW.xz - vec2(1.4, 0.6)) / vec2(3.0, 2.6)), 2.0));
        float key = pool > 0.02 ? openTo(vW, uKeyD, 0.3) : 1.0;
        gl_FragColor = vec4(uInk + vec3(0.05, 0.041, 0.033) * pool * mix(0.12, 1.0, key) * (1.0 - shade) * uAmp, 1.0);
      } else {
        float key = d < 9.0 ? openTo(vW, uKeyD, 0.3) : 1.0;
        float a = max(shade * 0.62, (1.0 - key) * 0.36 * exp(-max(0.0, d - 1.5) * 1.15));
        gl_FragColor = vec4(vec3(0.105, 0.09, 0.07) , a);
      }
    }`,
  transparent: true, depthWrite: false,
})
