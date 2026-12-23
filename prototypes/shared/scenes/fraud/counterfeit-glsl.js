/**
 * Shaders of ?fraud=counterfeit. One metal model for the ranks and the hero card: a few soft lobes stand in for the studio, and the
 * strip of light is an infinite tube parallel to the card's long edge, so it is solved in the card's own (y, z) plane.
 */
export const COMMON = /* glsl */ `
uniform vec3 uCam; uniform vec4 uStrip; uniform vec3 uStripC; uniform vec4 uLobeD[4]; uniform vec3 uLobeC[4]; uniform vec3 uSky; uniform vec3 uLow;
uniform vec3 uMetal; uniform vec3 uBack; uniform float uPaper; uniform float uAmb; uniform vec4 uFocus; uniform vec4 uFog; uniform vec3 uPool;
const float HW = 0.793;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** The studio, looked up with a reflection vector. k < 1 widens every lobe (rougher metal). */
vec3 studio(vec3 r, float k) {
  vec3 c = mix(uLow, uSky, smoothstep(-0.5, 0.9, r.y));
  for (int i = 0; i < 4; i += 1) c += uLobeC[i] * exp(uLobeD[i].w * k * (dot(r, uLobeD[i].xyz) - 1.0));
  return max(c, 0.0);
}
/** Tube light parallel to x at l = (y, z), all in card space. */
float tube(vec3 P, vec3 N, vec3 V, vec2 l, float a2) {
  vec3 R = reflect(-V, N);
  vec2 d = l - P.yz;
  float dist = length(d);
  float lx = clamp(R.x / max(length(R.yz), 0.12) * dist, -2.6, 2.6);
  vec3 L = normalize(vec3(lx, d));
  float nl = sat(dot(N, L)), nh = sat(dot(N, normalize(L + V))), q = nh * nh * (a2 - 1.0) + 1.0;
  return nl * min(a2 / (q * q) / sqrt(a2) * 0.32, 7.0) / (0.35 + dist * dist);
}
/** Light that gets past the next card, whose top edge is \`gap\` away at height 1. */
float slit(vec3 P, vec2 l, float gap) {
  vec2 d = l - P.yz;
  float h = P.y + d.x / max(abs(d.y), 0.02) * gap;
  return smoothstep(0.93, 1.08, h);
}
float focus(vec3 w) { return min(abs(1.0 / distance(w, uCam) - uFocus.x) * uFocus.y, 1.0); }
float haze(vec3 w) { return 1.0 - smoothstep(uFog.x, uFog.y, distance(w, uCam)); }
`

export const RANK_VERT = /* glsl */ `
attribute vec4 aI; uniform float uClose; uniform float uWave; uniform float uMirror; uniform float uPitch; uniform float uR0; uniform float uLift;
uniform vec4 uStrip; uniform vec3 uStripC; uniform vec3 uLateC;
varying vec4 vLight; varying vec3 vP; varying vec3 vN; varying vec3 vW; varying vec3 vI; varying vec2 vRot;
void main() {
  float side = sign(aI.y), k = aI.z;
  // the gap closes from both sides, nearest cards first
  float c = smoothstep(0.0, 1.0, uClose * 1.35 - k * 0.022);
  float th = aI.y - side * uPitch / aI.x * 0.5 * c * exp(-k * k / 260.0) * step(aI.w, 0.5);
  // and a soft lean runs outward from it
  float t = uWave - k * 0.45;
  float lean = -side * 0.11 * exp(-t * t * 0.045) * sin(t * 0.55 + 1.57) * exp(-k * 0.028) * step(0.001, uWave) * (aI.w < 0.5 ? 1.0 : 0.6);
  vec3 q = position, n = normal;
  q.y += 0.5;
  float cl = cos(lean), sl = sin(lean);
  q.yz = vec2(q.y * cl - q.z * sl, q.y * sl + q.z * cl);
  n.yz = vec2(n.y * cl - n.z * sl, n.y * sl + n.z * cl);
  vP = q; vN = n;
  float co = cos(th), si = sin(th);
  vec3 w = vec3(uR0 - aI.x * co + co * q.x - si * q.z, q.y, -aI.x * si + si * q.x + co * q.z);
  // the slot is empty here: its card is the hero mesh, and only its reflection is drawn, sinking as the hero rises
  bool slot = k < 0.5;
  if (slot) w.y += uLift;
  w.y *= uMirror;
  vLight = vec4(slot ? uLateC : uStripC, slot ? -uStrip.w : -aI.x * (uStrip.x - th));
  vW = w; vI = vec3(aI.x, th, aI.w); vRot = vec2(co, si);
  gl_Position = slot && uMirror > 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
}`

export const RANK_FRAG = COMMON + /* glsl */ `
uniform float uMirror; uniform float uPitch;
varying vec4 vLight; varying vec3 vP; varying vec3 vN; varying vec3 vW; varying vec3 vI; varying vec2 vRot;
void main() {
  vec3 N = normalize(vN), W = vW, cam = uCam;
  cam.y *= uMirror; W.y *= uMirror; // a reflected card is the same card seen from under the table
  vec3 Vw = normalize(cam - W), V = vec3(vRot.x * Vw.x + vRot.y * Vw.z, Vw.y, -vRot.y * Vw.x + vRot.x * Vw.z);
  vec3 dx = dFdx(N), dy = dFdy(N);
  float aa = min(0.3, 0.6 * (dot(dx, dx) + dot(dy, dy)));
  float face = smoothstep(0.97, 0.995, abs(N.z)), gap = uPitch - 0.062;
  // satin faces brushed along the long edge, polished bevels
  float g = vnoise(vec2(vP.x * 2.5 + vI.x * 9.0, vP.y * 90.0 + vI.y * 700.0)), px = fwidth(vP.y) * 90.0;
  g = mix(g, 0.5, sat(px - 0.4)) - 0.5;
  float a2 = mix(0.012, 0.075 + 0.05 * g, face) + aa;
  vec3 R = reflect(-V, N), Rw = vec3(vRot.x * R.x - vRot.y * R.z, R.y, vRot.y * R.x + vRot.x * R.z);
  float up = (1.0 - vP.y) / gap, out1 = (HW - abs(vP.x)) / gap;
  float open = mix(1.0, sat(1.0 / (1.0 + up * up * 2.5) + 0.55 / (1.0 + out1 * out1 * 5.0)), face);
  open *= mix(0.25, 1.0, smoothstep(0.0, 0.5, vP.y));
  float fres = 1.0 + 0.6 * pow(1.0 - sat(dot(N, V)), 4.0);
  vec3 c = studio(Rw, mix(1.0, 0.45, face)) * open * uAmb * (1.0 + face * g * 0.5);
  // the strip: y is its height, z how far in front of this card it hangs
  vec2 l = vec2(uStrip.y, vLight.w);
  float reach = exp(-pow(l.y / uStrip.z, 2.0));
  float s = tube(vP, N, V, l, a2) * mix(1.0, slit(vP, l, gap), face);
  float wide = tube(vP, N, V, l, 0.6) * mix(0.6, slit(vP, l, gap), face);
  c += vLight.rgb * (s * 1.1 + wide * 0.9) * reach * (1.0 + g * face * 0.7);
  c *= uMetal * fres;
  float hz = haze(vW);
  if (uMirror < 0.0) c *= 0.4 * exp(vW.y * 2.4);
  c = uPaper > 0.5 ? mix(uBack, c, hz) : c * hz;
  gl_FragColor = vec4(c, focus(vW));
}`

export const FLOOR_VERT = 'varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }'
export const FLOOR_FRAG = COMMON + /* glsl */ `
uniform float uR0; uniform float uGapR; uniform float uRanks; uniform vec3 uSun; uniform vec2 uArc; uniform float uPitch;
varying vec3 vW;
void main() {
  vec2 q = vec2(uR0 - vW.x, -vW.z); // polar around the centre of the ranks
  float r = length(q), th = atan(q.y, q.x), hz = haze(vW);
  float k = (uR0 - r) / uGapR, band = k < 0.0 ? -k * uGapR : abs(fract(k + 0.5) - 0.5) * uGapR; // distance from the middle of the nearest rank
  float inside = step(k, uRanks - 0.5) * smoothstep(uArc.x - 0.02, uArc.x, th) * smoothstep(uArc.y + 0.02, uArc.y, th);
  float under = inside * smoothstep(HW + 0.16, HW - 0.1, band);
  float contact = inside * smoothstep(HW + 0.75, HW, band);
  float dz = r * (uStrip.x - th);
  if (uPaper > 0.5) {
    // daylight comes low over the ranks: the outer rank lays one long soft shadow on the paper
    vec2 L = normalize(uSun.xz);
    float R1 = uR0 + HW, b = dot(vec2(vW.x - uR0, vW.z), L), cc = r * r - R1 * R1, disc = b * b - cc;
    float t = r > R1 ? (disc > 0.0 ? -b - sqrt(disc) : 1e3) : 0.0;
    float hEntry = t * uSun.y;
    vec2 e = vec2(vW.x, vW.z) + L * t; float the = atan(-e.y, uR0 - e.x);
    float pen = 0.10 + 0.32 * t;
    float shad = r > R1 ? 1.0 - smoothstep(1.0 - pen, 1.0 + pen * 0.6, hEntry) : 1.0;
    float slat = 0.5 + 0.5 * cos(the * uR0 / uPitch * 6.2832);
    shad *= 1.0 - mix(0.13, 0.26 * slat, smoothstep(0.0, 0.25, t)) * exp(-t * 1.2);
    shad *= smoothstep(uArc.x, uArc.x + 0.05, the) * smoothstep(uArc.y, uArc.y - 0.05, the);
    float d = shad * 0.42 * exp(-t * 0.18) + under * 0.22 + contact * 0.12;
    vec3 c = uBack * mix(vec3(1.0), vec3(0.33, 0.315, 0.29), sat(d));
    gl_FragColor = vec4(mix(uBack, c, hz), focus(vW));
  } else {
    float pool = 1.0 / (1.0 + dz * dz * 1.4) * exp(-pow(dz / uStrip.z, 2.0));
    float grain = vnoise(vW.xz * 60.0) * 0.5 + 0.75;
    vec3 c = uPool * pool * grain * smoothstep(-1.3, 0.0, k) * smoothstep(uRanks + 1.0, uRanks - 0.5, k) * (1.0 - 0.8 * under) * (1.0 - 0.6 * contact);
    gl_FragColor = vec4(c * hz, focus(vW)); // added over the reflected ranks
  }
}`

export const HERO_VERT = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vW;
void main() { vP = position; vN = normal; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`

export const HERO_FRAG = COMMON + /* glsl */ `
uniform mat3 uRot; uniform float uFree; uniform float uDim; uniform float uScan; uniform float uScanA; uniform float uEmber; uniform float uPitch;
uniform vec4 uKeyA; uniform vec3 uKeyC; uniform vec4 uKeyB; uniform vec3 uScanC; uniform vec3 uEmberC; uniform vec3 uChip; uniform float uInk; uniform float uMark; uniform float uLate;
varying vec3 vP; varying vec3 vN; varying vec3 vW;
const vec2 ROSE = vec2(0.25, -0.02);
float box(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
/** Two families of engraved lines as phases, one line per unit: the rosette (rose = 1) or the quiet waves around it. */
vec2 phases(vec2 p, float rose) {
  if (rose > 0.5) {
    vec2 q = p - ROSE; float r = length(q), a = atan(q.y, q.x), s = 0.075 * smoothstep(0.03, 0.38, r) * sin(a * 8.0);
    return vec2(r + s, r - s) * 25.0;
  }
  float s = 0.055 * sin(p.x * 5.2 + 0.7) + 0.018 * sin(p.x * 14.0);
  return vec2(p.y + s, p.y - s) * 24.0;
}
void main() {
  vec3 N = normalize(vN), Vw = normalize(uCam - vW), V = Vw * uRot;
  float face = smoothstep(0.97, 0.995, abs(N.z)), front = face * step(0.0, N.z), gap = uPitch - 0.062;
  vec2 p = vP.xy;
  float marked = front * uMark; // the engraving only wakes as the card leaves the rank
  float pxl = max(fwidth(p.x), fwidth(p.y)), hair = pxl * 0.75 + 0.0012;

  // ---- engraving
  vec2 rq = p - ROSE; float rr = length(rq), rose = step(rr, 0.394);
  // the forged piece: one segment of the rosette, cut by hand and set back a little turned and a little too far in
  float fa = atan(rq.y, rq.x) - 0.62;
  vec2 fb = abs(vec2(rr - 0.225, fa * rr)) - vec2(0.100, 0.022 + 0.34 * rr);
  float fd = max(fb.x, fb.y), in1 = 1.0 - smoothstep(-pxl * 0.5, pxl * 0.5, fd);
  float ca = cos(0.21), sa = sin(0.21);
  vec2 ps = in1 > 0.5 ? ROSE + mat2(ca, sa, -sa, ca) * rq * (1.0 + 0.017 / max(rr, 0.05)) : p;
  float chipD = box(p - vec2(-0.47, 0.1), vec2(0.115, 0.09), 0.026), inset = box(p, vec2(0.735, 0.442), 0.045);
  float freq = mix(24.0, 35.0, rose), wd = pxl * freq * 1.3, crisp = 1.0 - sat(wd * 1.7 - 0.55);
  vec2 ld = 1.0 - smoothstep(vec2(0.11 - wd), vec2(0.16 + wd), abs(fract(phases(ps, rose)) - 0.5) * 2.0);
  ld = mix(vec2(0.2), ld, crisp);
  float field = mix(0.30 * step(inset, 0.0) * smoothstep(0.02, 0.024, chipD), step(0.082, rr), rose) * uMark;
  float cutl = max(ld.x, ld.y) * field;
  float ink = max(cutl, 0.8 * (1.0 - smoothstep(hair * 0.6, hair * 1.6, min(min(abs(rr - 0.394), abs(rr - 0.082)), abs(inset))))) * marked;
  // slope of the grooves, from the same phases a hair away
  vec2 e = vec2(0.0018, 0.0);
  vec2 hx = abs(fract(phases(ps + e.xy, rose)) - 0.5) - abs(fract(phases(ps - e.xy, rose)) - 0.5), hy = abs(fract(phases(ps + e.yx, rose)) - 0.5) - abs(fract(phases(ps - e.yx, rose)) - 0.5);
  vec2 slope = vec2(hx.x + hx.y, hy.x + hy.y) * crisp * field * mix(0.8, 1.0, rose);

  // ---- chip: a plain pad with a few parting lines, and three low embossed bars
  float chip = (1.0 - smoothstep(-pxl * 0.5, pxl * 0.5, chipD)) * marked;
  vec2 cp = p - vec2(-0.47, 0.1);
  float cut = min(min(abs(abs(cp.x) - 0.045), abs(cp.y) + step(abs(cp.x), 0.045)), abs(box(cp, vec2(0.045, 0.045), 0.012)));
  float part = (1.0 - smoothstep(hair, hair * 2.0, cut)) * chip;
  slope *= 1.0 - chip;
  slope += -cp * smoothstep(-0.016, -0.002, chipD) * chip * 5.0;
  vec2 bp = p - vec2(-0.47, -0.27);
  float bar = min(min(box(bp + vec2(0.1, 0.0), vec2(0.115, 0.017), 0.017), box(bp - vec2(0.09, 0.0), vec2(0.045, 0.017), 0.017)), box(bp - vec2(-0.13, -0.07), vec2(0.085, 0.017), 0.017));
  float barIn = (1.0 - smoothstep(-pxl * 0.5, pxl * 0.5, bar)) * marked;
  slope = mix(slope, vec2(0.0, (bp.y < -0.035 ? bp.y + 0.07 : bp.y) * 26.0), barIn);
  ink *= (1.0 - barIn) * (1.0 - chip);

  float g = vnoise(vec2(p.x * 3.0, p.y * 210.0)) * 0.6 + vnoise(vec2(p.x * 9.0 + 7.0, p.y * 520.0)) * 0.4;
  g = mix(g, 0.5, sat(fwidth(p.y) * 260.0 - 0.5)) - 0.5;
  vec3 Nf = normalize(vec3(N.xy + front * (slope * 0.26 + vec2(0.0, g * 0.03)), N.z));
  vec3 dx = dFdx(N), dy = dFdy(N);
  float a2 = mix(mix(0.012, 0.04, uFree), 0.07 + 0.05 * g, face) + min(0.3, 0.6 * (dot(dx, dx) + dot(dy, dy)));

  vec3 R = reflect(-V, Nf), Rw = uRot * R;
  vec3 P = vP + vec3(0.0, 0.5, 0.0);
  float up = (1.0 - P.y) / gap, out1 = (HW - abs(P.x)) / gap;
  float open = mix(1.0, sat(1.0 / (1.0 + up * up * 2.5) + 0.55 / (1.0 + out1 * out1 * 5.0)), face) * mix(0.25, 1.0, smoothstep(0.0, 0.5, P.y));
  open = mix(open, 1.0, uFree);
  float fres = 1.0 + 0.6 * pow(1.0 - sat(dot(Nf, V)), 4.0);
  vec3 c = studio(Rw, mix(1.0, 0.45, face)) * open * mix(uAmb, 1.0, uFree);
  // the key for the close-up: a tall soft window that slides over the brushed face as the card turns
  vec3 kr = Rw - uKeyA.xyz * dot(Rw, uKeyA.xyz);
  c += uKeyC * uFree * exp(-(dot(kr, kr) - 0.86 * pow(dot(kr, uKeyB.xyz), 2.0)) * mix(60.0, uKeyA.w, face)) * step(0.0, dot(Rw, uKeyA.xyz));
  vec2 l = vec2(uStrip.y, -uStrip.w);
  float reach = exp(-pow(l.y / uStrip.z, 2.0)) * (1.0 - uFree), sl = mix(1.0, slit(P, l, gap), face);
  c += uStripC * (tube(P, Nf, V, l, a2) * 1.1 * sl + tube(P, Nf, V, l, 0.6) * 0.9 * mix(0.6, sl, face)) * reach;
  c *= mix(1.0 + 0.9 * uFree, 1.0, face); // the bevels stay polished in the close-up
  vec3 tint = mix(uMetal, uChip, chip);
  c *= tint * fres * (1.0 + g * face * 0.45) * (1.0 + ink * uInk) * (1.0 - part * 0.75);

  // ---- the reader: a hair of light crossing the face, raking the grooves beside it and leaving them faintly awake
  float ds = p.x - uScan, near = exp(-ds * ds * 420.0), wake = smoothstep(0.0, -0.05, ds) * exp(ds * 1.1);
  vec3 rake = normalize(vec3(-ds, 0.0, 0.05));
  float lit = pow(sat(dot(Nf, rake)), 3.0);
  c += uScanC * uScanA * front * (exp(-ds * ds / (pxl * pxl * 0.35 + 1e-6)) * 1.7 + near * (0.02 + 0.55 * lit * (0.2 + ink)) + wake * ink * 0.10);

  // ---- where the lines do not meet
  float read = smoothstep(0.0, -0.10, ds) * uEmber;
  float seam = 1.0 - smoothstep(hair * 0.8, hair * 2.2, abs(fd)), inner = in1 * (0.40 + 0.60 * smoothstep(-0.075, -0.005, fd));
  float hot = (seam * 0.16 + inner * cutl * 1.25 + in1 * 0.035 + 0.30 * exp(-max(fd, 0.0) * 30.0) * cutl * (1.0 - in1)) * read * front;
  if (uPaper > 0.5) c = mix(c, uEmberC, sat(hot * 0.95)); else c = c * (1.0 - 0.7 * in1 * read * front) + uEmberC * hot;

  c *= mix(vec3(1.0), vec3(1.12, 0.66, 0.24), uLate); // on paper the late glint is a warm tint, light alone would not show
  c *= uDim;
  gl_FragColor = vec4(c, focus(vW));
}`
