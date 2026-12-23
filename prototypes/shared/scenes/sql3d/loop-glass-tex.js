/** Baked line work of ?sql=loop-glass: the engraving inside each slab, the fracture map and the level names. All canvas 2D. */
const TAU = Math.PI * 2
const PX = 320 // texels per scene unit
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

function board(THREE, w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
  g.lineCap = g.lineJoin = 'round'
  draw(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 8
  t.flipY = false
  return t
}

/**
 * level 0..3; B = slab half extents, hub = [x, z] where the light passes. r: main layer, g: deeper layer, b: vias and seeds.
 * The picture is laid flat on the slab: canvas x is slab x, canvas y (down) is slab z (toward the viewer).
 */
export function makeEngraving(THREE, level, B, hub) {
  return board(THREE, Math.round(B[0] * 2 * PX), Math.round(B[2] * 2 * PX), (g) => {
    const rnd = random(91 + level * 57), px = 1 / PX, W = B[0] - 0.1, D = B[2] - 0.1
    g.setTransform(PX, 0, 0, PX, B[0] * PX, B[2] * PX)
    g.globalCompositeOperation = 'lighter'
    const line = (pts, c, w = 1.5) => { g.strokeStyle = c; g.lineWidth = w * px; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke() }
    const via = (x, y, r, c = '#f0f', w = 1.4) => { g.strokeStyle = c; g.lineWidth = w * px; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke() }
    const dot = (x, y, r, c = '#00f') => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill() }
    const [hx, hz] = hub
    // a trace with one 45 degree bend from a to b
    const trace = (ax, ay, bx, by, c, w) => {
      const dx = bx - ax, dy = by - ay, m = Math.min(Math.abs(dx), Math.abs(dy)), k = Math.abs(dx) > Math.abs(dy)
      const mx = k ? bx - Math.sign(dx) * m : ax, my = k ? ay : by - Math.sign(dy) * m
      line([[ax, ay], [mx, my], [bx, by]], c, w)
    }
    if (level === 0) { // ASK: loose traces, all of them leaning toward one place
      for (let i = 0; i < 46; i += 1) {
        const a = (i / 46) * TAU + rnd() * 0.08, r0 = 0.24 + rnd() * rnd() * 0.7, r1 = r0 + 0.25 + rnd() * 1.1
        const cl = (v, m) => Math.max(-m, Math.min(m, v))
        const x0 = hx + Math.cos(a) * r0, y0 = hz + Math.sin(a) * r0, x1 = cl(hx + Math.cos(a) * r1 * 1.3, W), y1 = cl(hz + Math.sin(a) * r1, D)
        const c = i % 3 ? '#e00' : '#0c0'
        trace(x1, y1, x0, y0, c)
        via(x0, y0, 0.012)
        if (rnd() < 0.5) dot(x1, y1, 0.009, '#a0f')
      }
      via(hx, hz, 0.19, '#f00'); via(hx, hz, 0.205, '#600')
    } else if (level === 1) { // SAFETY CHECK: nested gates, each open somewhere else
      for (let i = 0; i < 9; i += 1) {
        const w = 0.22 + i * 0.165, h = 0.17 + i * 0.115, r = 0.05 + i * 0.012, c = i % 2 ? '#0c0' : '#e00'
        const P = 4 * (w + h), gap = 0.12 + rnd() * 0.1
        g.strokeStyle = c; g.lineWidth = 1.6 * px
        g.setLineDash([P * 0.5 - gap, gap]); g.lineDashOffset = rnd() * P
        g.beginPath(); g.roundRect(hx - w, hz - h - i * 0.035, w * 2, h * 2, r); g.stroke()
        g.setLineDash([])
      }
      for (let i = -9; i <= 9; i += 1) {
        const x = (i / 9.5) * W
        line([[x, -D], [x, -D + 0.07 + (i % 3 === 0 ? 0.08 : 0)]], '#a00', 1.3); line([[x, D], [x, D - 0.07 - (i % 3 === 0 ? 0.05 : 0)]], '#a00', 1.3)
      }
      for (let x = -W; x <= W; x += 0.21) for (let y = -D; y <= D; y += 0.21) dot(x, y, 0.0045, '#063')
    } else if (level === 2) { // RUN: dense buses that bend around the point where the work happens
      for (const s of [-1, 1]) for (let i = 0; i < 17; i += 1) {
        const o = 0.2 + i * 0.036, x0 = -W + rnd() * 0.25, x1 = W - rnd() * 0.25, far = s * (o + 0.18 + (i % 4) * 0.004), y = (v) => Math.max(-D, Math.min(D, hz + v))
        const c = i % 4 === 1 ? '#0c0' : '#d00'
        line([[x0, y(far * 1.5 + s * 0.1)], [hx - 0.62 - i * 0.02, y(far * 1.5 + s * 0.1)], [hx - 0.3 - i * 0.012, y(far)], [hx + 0.3 + i * 0.012, y(far)], [hx + 0.62 + i * 0.02, y(far * 1.5 + s * 0.1)], [x1, y(far * 1.5 + s * 0.1)]], c, 1.35)
        if (i % 3 === 0) { via(x0, y(far * 1.5 + s * 0.1), 0.011); via(x1, y(far * 1.5 + s * 0.1), 0.011) }
      }
      for (let i = 0; i < 28; i += 1) { const a = (i / 28) * TAU; line([[hx + Math.cos(a) * 0.15, hz + Math.sin(a) * 0.12], [hx + Math.cos(a) * 0.23, hz + Math.sin(a) * 0.19]], '#c00', 1.3) }
      line([[-W, hz], [hx - 0.3, hz]], '#0a0', 1.4); line([[hx + 0.3, hz], [W, hz]], '#a00', 1.4)
    } else { // ANSWER: whole rings, evenly spaced
      for (let i = 1; i < 15; i += 1) {
        g.save(); g.beginPath(); g.rect(-W, -D, 2 * W, 2 * D); g.clip()
        via(hx, hz, i * 0.128, i % 3 === 0 ? '#f00' : i % 3 === 1 ? '#900' : '#0a0', i % 3 === 0 ? 1.7 : 1.3)
        g.restore()
      }
      for (let i = 0; i < 72; i += 1) { const a = (i / 72) * TAU, r = i % 6 ? 0.36 : 0.33; line([[hx + Math.cos(a) * r, hz + Math.sin(a) * r], [hx + Math.cos(a) * 0.384, hz + Math.sin(a) * 0.384]], '#c00', 1.2) }
    }
    if (level !== 3) for (let i = 0; i < 26; i += 1) dot((rnd() * 2 - 1) * W, (rnd() * 2 - 1) * D, 0.003 + rnd() * rnd() * 0.007, '#00a') // seeds in the melt
  })
}

/** The fracture: r coverage, g coverage times arrival (path length from the contact point, 0..1), so it can grow and close. */
export function makeFracture(THREE, B, hub) {
  return board(THREE, Math.round(B[0] * 2 * PX), Math.round(B[2] * 2 * PX), (g) => {
    const rnd = random(4211), REACH = 2.1
    g.setTransform(PX, 0, 0, PX, B[0] * PX, B[2] * PX)
    const grow = (x, y, a, s, len, w, depth) => {
      const turn = a
      for (let l = 0, step = 0; l < len; l += step) { // straight runs with small hard kinks, the way glass goes
        step = 0.03 + rnd() * 0.11
        a = turn + (a - turn) * 0.6 + (rnd() - 0.5) * (rnd() < 0.16 ? 1.1 : 0.3)
        const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step
        s += step
        g.strokeStyle = `rgb(255 ${Math.min(255, Math.round((s / REACH) * 255))} 0)`
        g.lineWidth = Math.max(0.8, w * (1 - 0.7 * (l / len))) / PX
        g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke()
        x = nx; y = ny
        if (depth < 3 && l > 0.08 && rnd() < 0.15 - depth * 0.03) grow(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.5), s, (len - l) * (0.35 + rnd() * 0.45), w * 0.62, depth + 1)
      }
    }
    const n = 9, lens = [1.7, 0.85, 1.2, 0.6, 1.95, 1.15, 1.5, 0.7, 1.35]
    for (let i = 0; i < n; i += 1) grow(hub[0], hub[1], (i / n) * TAU + 0.25 + (rnd() - 0.5) * 0.45, 0, lens[i], 1.9, 0)
    // a few chords between the first cracks, close to the contact point
    for (let i = 0; i < 3; i += 1) { const r = 0.12 + i * 0.09, a = rnd() * TAU; g.strokeStyle = `rgb(255 ${Math.round((r * 1.3 / REACH) * 255)} 0)`; g.lineWidth = 1.1 / PX; g.beginPath(); g.arc(hub[0], hub[1], r, a, a + 0.5 + rnd() * 0.9); g.stroke() }
  })
}

/** Four rows, one level name each, top row first. */
export async function makeNames(THREE, names) {
  const mono = (getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace")
  const font = `500 76px ${mono}`
  await Promise.race([document.fonts.load(font).catch(() => {}), new Promise((r) => setTimeout(r, 1200))])
  const t = board(THREE, 1024, 512, (g) => {
    g.font = font
    g.letterSpacing = '9px'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff'
    names.forEach((s, i) => g.fillText(s, 6, i * 128 + 66))
  })
  t.flipY = true
  return t
}
