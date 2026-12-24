/** Materials for ridges.js: the ground (one mesh, all light and mist in its shader), the running lights, the beam. */
import { SEAM_GLSL, MAP, PATCH, SUN } from './ridges-field.js'

const f = (n) => Number(n).toFixed(4)
export const COUNT = 16 // running lights that also light the ground

const RELIEF = /* glsl */ `
uniform sampler2D uMap; uniform sampler2D uPatch; uniform float uLoose;
${SEAM_GLSL}
// height, normal.xz, sunlight at a print-space point
vec4 relief(vec2 p) {
  vec4 a = texture2D(uMap, p / vec2(${f(MAP[0])}, ${f(MAP[1])}) + 0.5);
  if (uLoose > 0.001) { vec2 q = (p - S0) / ${f(PATCH)}; vec4 b = texture2D(uPatch, q + 0.5); a = mix(a, b, uLoose * smoothstep(0.48, 0.36, max(abs(q.x), abs(q.y)))); }
  return a;
}
float height(vec2 p, float lod) {
  vec2 q = (p - S0) / ${f(PATCH)}; float k = uLoose * smoothstep(0.48, 0.36, max(abs(q.x), abs(q.y)));
  float a = k < 0.999 ? textureLod(uMap, p / vec2(${f(MAP[0])}, ${f(MAP[1])}) + 0.5, lod).r : 0.0;
  return k > 0.001 ? mix(a, textureLod(uPatch, q + 0.5, lod).r, k) : a;
}
// the copy side of the frame stays empty
uniform vec4 uQuiet; uniform vec2 uRes;
float quiet() { vec2 s = gl_FragCoord.xy / uRes; return smoothstep(uQuiet.x, uQuiet.y, s.x + (s.y - 0.5) * 0.06) * smoothstep(uQuiet.z, uQuiet.w, s.y); }`

export function makeLook(THREE, relief, grain) {
  const v3 = (...a) => ({ value: new THREE.Vector3(...a) })
  const shared = {
    uMap: { value: relief.main.texture }, uPatch: { value: relief.patch.texture }, uLoose: { value: 0 },
    uQuiet: { value: new THREE.Vector4() }, uRes: { value: new THREE.Vector2(1, 1) }, uDark: { value: 1 }, uTime: { value: 0 }, uPx: { value: 1 },
    uFlow: { value: 0 }, uBack: v3(0.0095, 0.0095, 0.0108),
  }
  const ground = new THREE.ShaderMaterial({
    uniforms: {
      ...shared, uGrain: { value: grain }, uSun: { value: new THREE.Vector3(...SUN).normalize() },
      uL: { value: Array.from({ length: COUNT }, () => new THREE.Vector4()) },
      uHero: { value: new THREE.Vector4() }, uHeroC: v3(1, 0.5, 0.12), uRay: { value: new THREE.Vector4(1, 0, 0, 0) },
      uMark: { value: new THREE.Vector4() }, uMist: { value: 1 }, uCount: { value: 0 }, uMoon: { value: new THREE.Vector4(0, 0, 20, 1) }, uFar: { value: new THREE.Vector2(20, 60) },
    },
    vertexShader: /* glsl */ `precision highp float; varying vec3 vP; uniform float uPx;
      ${RELIEF.replace(/uniform vec4 uQuiet[\s\S]*$/, '')}
      void main() { vP = vec3(position.x, 0.0, position.z); vec2 p = vec2(vP.x, -vP.z); float px = 1.0 / (distance(cameraPosition, vec3(p.x, 0.0, -p.y)) * uPx); // pixels per ridge: far off, the mesh only carries the mean height
        vP.y = height(p, mix(1.5, 5.0, smoothstep(44.0, 26.0, px))) + swell(p); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec3 vP;
      ${RELIEF}
      uniform sampler2D uGrain; uniform vec3 uSun, uHeroC, uBack; uniform vec4 uL[${COUNT}]; uniform vec4 uHero, uRay, uMark, uMoon;
      uniform float uDark, uTime, uMist; uniform int uCount; uniform vec2 uFar;
      vec3 unfilm(vec3 y) { vec3 a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -(0.000090537 + 0.238081 * y); return 0.6 * (-b + sqrt(b * b - 4.0 * a * c)) / (2.0 * a); }
      void main() {
        float q = quiet();
        vec2 oval = vec2(vP.x / 25.0, vP.z / 31.5);
        float edge = smoothstep(1.0, 0.66, length(oval)); edge *= edge;
        float keep = q * edge;
        if (keep < 0.004) { gl_FragColor = vec4(uBack * uDark, uDark); return; }
        vec2 p = vec2(vP.x, -vP.z);
        vec4 m = relief(p); vec2 sw = swellSlope(p); m.yz += vec2(-sw.x, sw.y); float base = vP.y - m.x;
        vec3 V = cameraPosition - vP; float dist = length(V); V /= dist;
        vec4 g1 = texture2D(uGrain, p * 0.80), g2 = texture2D(uGrain, p.yx * 0.21 + 0.37);
        vec2 gn = (g1.xy - 0.5) * 0.62 + (g2.xy - 0.5) * 0.30;
        // rake lines: contours of the relief, only where they are wide enough to draw
        float rk = m.x * 66.0; gn -= m.yz * cos(rk) * 0.15 * smoothstep(1.3, 0.35, fwidth(rk)) * smoothstep(0.02, 0.08, m.x);
        vec3 N = normalize(vec3(m.y + gn.x, 1.0, m.z + gn.y));
        vec3 Ns = normalize(vec3(m.y, 1.0, m.z));
        float tone = 0.62 + 0.46 * g1.b + 0.30 * g2.b;
        float sand = 1.0 - 0.72 * smoothstep(0.90, 1.04, pow(pow(abs(p.x / 19.6), 2.25) + pow(abs((p.y + 0.3) / 26.2), 2.25), 0.444)); // untouched sand is darker
        float low = 1.0 - smoothstep(0.0, 0.30, m.x); // trough
        float ao = mix(1.0, 0.36, low);
        float nl = max(dot(N, uSun), 0.0), sun = m.w * nl;
        vec3 H = normalize(uSun + V);
        float sheen = pow(max(dot(N, H), 0.0), 26.0) * m.w * 1.7;
        float sky = (0.55 + 0.45 * Ns.y) * ao;
        float fill = max(dot(Ns, normalize(vec3(0.55, 0.5, 0.75))), 0.0) * ao;

        // running lights: a small pool on the ridge under each
        float pool = 0.0;
        for (int i = 0; i < uCount; i++) { vec3 d = uL[i].xyz - vP; float r2 = dot(d, d); pool += uL[i].w * (0.25 + max(dot(N, d) / sqrt(r2 + 0.01), 0.0)) / (0.10 + r2 * (1.0 + r2 * 1.1)); }

        // the light that stops: near field with real cast shadows from the ridges, plus the narrow raking beam
        vec3 hero = vec3(0.0); vec2 s = seamUV(p);
        if (uHero.w > 0.002) {
          vec3 d = uHero.xyz - vP; float r = length(d);
          if (r < 9.5) {
            vec3 l = d / r; float sh = 1.0;
            vec2 stp = vec2(l.x, -l.z); float rise = l.y, reach = min(r * 0.92, 2.0);
            if (r < 7.0 && dot(N, l) > 0.0) for (int i = 1; i <= 4; i++) { float t = reach * (float(i) - 0.35) / 4.0; sh = min(sh, 0.5 + 5.0 * (m.x + 0.012 + (rise - dot(sw, stp)) * t - height(p + stp * t, 0.0)) / (0.12 + t * 0.55)); }
            sh = mix(smoothstep(0.0, 1.0, clamp(sh, 0.0, 1.0)), 0.7, smoothstep(5.5, 7.0, r)); // far out the light is too faint for its shadows to show
            float nd = max(dot(N, l), 0.0);
            hero = uHeroC * uHero.w * nd * sh / (0.35 + r * r) * smoothstep(9.5, 5.0, r);
            vec2 w = -d.xz * vec2(1.0, -1.0); float along = dot(w, uRay.xy), across = w.x * uRay.y - w.y * uRay.x;
            float wd = 0.10 + 0.085 * along;
            float ray = uRay.w * step(0.0, along) * exp(-across * across / (wd * wd)) * smoothstep(8.8, 6.0, along) * smoothstep(0.2, 1.2, along);
            vec3 rc = mix(uHeroC, vec3(1.0, 0.075, 0.018), uRay.z * exp(-s.y * s.y * 0.5));
            hero += rc * ray * (0.06 + nd * sh) / (0.55 + 0.16 * r);
          }
        }
        // the fault: a hairline of ember in the cut, and what it throws on the ridges beside it
        float win = seamWin(s.x), front = smoothstep(uMark.y - 0.5, uMark.y + 0.5, s.x), sd = abs(s.y);
        float cut = uMark.x * win * front * (0.62 + 0.24 * sin(s.x * 3.1 + 0.4) + 0.14 * sin(s.x * 7.7)) * exp(-pow(sd / uMark.z, 2.0));
        float glow = uMark.x * win * front * (0.5 * exp(-sd * 2.6) + 0.13 * exp(-sd * 0.8)) * (0.35 + 0.65 * max(-sign(s.y) * dot(N.xz, vec2(ST.x, -ST.y)) * 1.6, 0.0));

        float mn = 0.5 + 0.25 * sin(p.x * 0.42 + uTime * 0.05 + 1.7 * sin(p.y * 0.23 - uTime * 0.03)) + 0.25 * sin(p.y * 0.61 - p.x * 0.17 + uTime * 0.04);
        float mist = uMist * exp(-max(m.x, 0.0) * 9.0) * (0.25 + 0.75 * mn) * min(1.0, 0.22 / max(V.y, 0.08));

        if (uDark > 0.5) {
          vec3 alb = vec3(0.037, 0.0375, 0.0405) * tone * sand;
          vec2 mq = (p - uMoon.xy) / uMoon.z; vec3 moon = vec3(0.76, 0.86, 1.02) * uMoon.w * (0.10 + 0.90 * exp(-dot(mq, mq)));
          vec3 c = alb * (moon * (9.0 * sun + 0.30 * fill + 0.09 * sky)) + moon * sheen * 0.16 * tone * sand;
          c += moon * g1.a * step(0.45, g1.a) * m.w * pow(max(dot(N, H), 0.0), 6.0) * 0.9;
          c += alb * vec3(0.62, 0.80, 1.0) * pool * 3.4 + tone * hero * 0.075;
          vec3 mc = moon * (0.026 + 0.050 * m.w) + hero * 0.018 + vec3(0.6, 0.8, 1.0) * pool * 0.012;
          c = mix(c, mc, clamp(mist * 0.62, 0.0, 0.75));
          c += vec3(1.0, 0.048, 0.014) * (cut * uMark.w + glow * 0.30 * tone);
          c = mix(c, mix(vec3(0.030, 0.036, 0.048), uBack, smoothstep(uFar.x, uFar.y * 1.15, dist)), smoothstep(uFar.x, uFar.y, dist));
          gl_FragColor = vec4(mix(uBack, c, keep), 1.0);
        } else {
          // colours here are what should reach the screen; unfilm() undoes the film curve of the output pass
          vec3 paper = vec3(0.806, 0.791, 0.708);
          float k = m.w * max(dot(normalize(vec3(m.y + gn.x * 0.8, 1.0, m.z + gn.y * 0.8)), uSun), 0.0) / uSun.y;
          float key = min(k, 1.0) + 0.16 * smoothstep(1.0, 2.0, k);
          vec3 c = mix(vec3(0.385, 0.375, 0.385) * mix(0.72, 1.0, ao) * (0.8 + 0.5 * fill), vec3(1.0), key) * mix(1.0, tone, 0.10);
          c *= 1.0 - min(0.5, pool * 0.055);
          float am = clamp(dot(hero, vec3(0.42)), 0.0, 1.0) * clamp(uHeroC.r - uHeroC.b, 0.0, 1.0);
          c = mix(c, mix(c, vec3(1.0), 0.55) * mix(vec3(1.06, 0.72, 0.30), vec3(1.0, 0.30, 0.16), clamp(1.0 - hero.g / max(hero.r, 1e-3) * 2.2, 0.0, 1.0)), am * 0.92);
          c = mix(c, vec3(0.93, 0.92, 0.88), clamp(mist * 0.22, 0.0, 0.4));
          c = mix(c, vec3(0.68, 0.075, 0.04), clamp(cut * 1.1 + glow * 0.55, 0.0, 0.95));
          c = unfilm(min(c * paper, vec3(0.93)));
          float a = keep * smoothstep(uFar.y, uFar.x, dist);
          gl_FragColor = vec4(c * a, a);
        }
      }`,
  })

  // trails: ribbons on the crests, drawn where a light has just passed
  const trail = new THREE.ShaderMaterial({
    uniforms: { ...shared, uAmp: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `precision highp float; attribute vec4 aDir; attribute vec4 aRun; varying vec2 vS; varying float vA; varying float vHead;
      uniform float uPx, uFlow; ${RELIEF.replace(/uniform vec4 uQuiet[\s\S]*$/, '')}
      void main() {
        vec3 w = vec3(position.x, 0.0, position.z); w.y = height(vec2(w.x, -w.z), 0.0) + swell(vec2(w.x, -w.z)) + 0.05;
        float d = distance(cameraPosition, w), wd = max(0.035, d * uPx * 1.1);
        w.xz += aDir.xy * aDir.z * wd; vS = vec2(aDir.w, aDir.z);
        vHead = mod(aRun.x + aRun.y * uFlow, aRun.z + 14.0); vA = smoothstep(75.0, 40.0, d * uPx * 900.0) * smoothstep(0.0, 4.0, aDir.w) * smoothstep(aRun.z, aRun.z - 4.0, aDir.w) * aRun.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vS; varying float vA; varying float vHead; uniform float uDark, uAmp; ${RELIEF}
      void main() {
        float b = vHead - vS.x; if (b < 0.0) discard;
        float a = uAmp * vA * exp(-b * 0.34) * (1.0 - vS.y * vS.y) * quiet();
        gl_FragColor = uDark > 0.5 ? vec4(vec3(0.55, 0.74, 1.0) * a * 0.75, 0.0) : vec4(vec3(0.05, 0.055, 0.07) * a * 0.55, a * 0.55);
      }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  })
  const spark = new THREE.ShaderMaterial({
    uniforms: { ...shared }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `precision highp float; attribute vec4 aCol; varying vec4 vC; uniform float uPx, uDark; ${RELIEF.replace(/uniform vec4 uQuiet[\s\S]*$/, '')}
      void main() { vC = aCol; vec2 q = vec2(position.x, -position.z); vec4 mv = viewMatrix * vec4(position.x, height(q, 0.0) + swell(q) + position.y, position.z, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(mix(0.56, 0.42, uDark) / (-mv.z * uPx), mix(11.0, 8.0, uDark), 90.0); }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec4 vC; uniform float uDark; ${RELIEF}
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || vC.a < 0.003) discard;
        float core = uDark > 0.5 ? smoothstep(0.20, 0.08, d) : smoothstep(0.40, 0.30, d), halo = pow(1.0 - d, 3.2), q = quiet();
        if (uDark > 0.5) gl_FragColor = vec4((mix(vC.rgb, vec3(1.0), 0.35) * core * 4.5 + vC.rgb * halo * 0.5) * vC.a * q, 0.0);
        else { float a = clamp(core + halo * 0.18, 0.0, 1.0) * min(vC.a, 1.0) * q; gl_FragColor = vec4(vC.rgb * a, a); }
      }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  })
  const beam = new THREE.ShaderMaterial({
    uniforms: { ...shared, uA: v3(), uB: v3(), uAmp: { value: 0 }, uC: v3(1, 0.4, 0.1) }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec2 vQ; uniform vec3 uA, uB;
      void main() { vQ = position.xy; vec3 w = mix(uA, uB, vQ.y); vec3 side = normalize(cross(uB - uA, cameraPosition - w)); w += side * vQ.x * (0.03 + 0.55 * vQ.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: /* glsl */ `precision highp float; varying vec2 vQ; uniform vec3 uC; uniform float uAmp, uDark;
      void main() { float a = uAmp * exp(-vQ.x * vQ.x * 5.0) * (1.0 - vQ.x * vQ.x) * pow(max(1.0 - vQ.y, 0.0), 0.8) * smoothstep(0.0, 0.05, vQ.y); gl_FragColor = uDark > 0.5 ? vec4(uC * a, 0.0) : vec4(uC * 0.8 * a, a) * 0.5; }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  })
  return { shared, ground, trail, spark, beam }
}
