/**
 * Behaviour shared by the two handheld variants.
 *
 *   import { initPage } from '/shared/p2/page.js'
 *   initPage({ profile: 'cartridge' | 'hero' })
 *
 * One fixed canvas (#gb-stage) carries the handheld for the whole page. Its pose is a scroll-keyed track built from the
 * sections' real positions, so it works at any viewport. Everything lazy: three.js loads only when a section is near.
 */
import { initThemeToggle, currentTheme } from '/shared/ui/theme.js'
import { initSeps } from '/shared/p2/seps/index.js'
import { mountSqlViz, sqlVariant, SQL_GL } from '/shared/p2/sqlviz/index.js'
import { initNameMorph } from '/shared/p2/name-morph.js'
import { stableVh } from '/shared/ui/viewport.js'
import { initSmoothScroll } from '/shared/ui/smooth.js'
import { initDisclosure, initScrollSpy } from '/shared/ui/nav.js'
import { lazyF1, lazyTransit, canRunWebGL, pixelRatioCap } from '/shared/lazy.js'
import { lazyScene } from '/shared/gl/lazy-scene.js'
import { initSettle } from '/shared/p2/settle.js'
import { initEggs } from '/shared/p2/eggs.js'
import { exitKeys, exitFade, EXIT_NAMES } from '/shared/p2/exit-variants.js'

const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

/** 0..1 progress through an element's pinned runway (scroll distance minus one viewport). */
function runwayProgress(el) {
  const rect = el.getBoundingClientRect()
  const range = rect.height - stableVh()
  return range > 0 ? clamp(-rect.top / range) : 0
}
const docY = (el) => el.getBoundingClientRect().top + scrollY

/** Poster for the current theme: /posters/x.jpg becomes /posters/x-light.jpg in the light theme. */
const themed = (src, theme = currentTheme()) => (theme === 'light' ? src.replace(/\.(jpg|webp)$/, '-light.$1') : src)
const handles = []
/** Keep a mounted scene handle so the theme toggle can retint it live. */
function track(promise) {
  promise?.then?.((h) => { if (h) { handles.push(h); window.__HANDLES = handles; (h.setTheme ?? h.scene?.setTheme)?.(currentTheme()) } })
}
/** The static console posters come in a light version too. Only fetched when they are shown (no WebGL / reduced motion). */
function swapConsolePosters(theme) {
  if (!document.documentElement.classList.contains('no-gl')) return
  for (const el of $$('.gb-still > *')) {
    const attr = el.tagName === 'SOURCE' ? 'srcset' : 'src'
    el.setAttribute(attr, themed(el.dataset[attr], theme))
  }
}
function onTheme(theme) {
  swapConsolePosters(theme)
  for (const h of handles) (h.setTheme ?? h.scene?.setTheme)?.(theme)
  window.__GB?.setTheme?.(theme)
  for (const el of $$('[data-poster]')) { const img = $('.webgl-poster', el); if (img) img.src = themed(el.dataset.poster, theme) }
}

export function initPage({ profile }) {
  initSeps()
  { // tab title while the tab is in the background
    const title = document.title
    document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'Query still running...' : title })
  }
  initSmoothScroll()
  initSettle()
  initEggs()
  initNameMorph({ h1: $('.hero--console .hero-copy h1'), brand: $('.top .brand'), reduced: reducedMotion })
  document.addEventListener('themechange', (e) => onTheme(e.detail))
  initThemeToggle($('[data-theme-toggle]'))
  const menuBtn = $('.menu-btn')
  if (menuBtn) initDisclosure(menuBtn, $('.top nav'))
  initScrollSpy($$('.top nav a[href^="#"]'))

  // The bar floats over dark stages even in the light theme: flip it to light-on-dark there.
  const stages = $$('.hero, .proj')
  const mark = () => {
    const over = stages.some((el) => { const r = el.getBoundingClientRect(); return r.top <= 28 && r.bottom >= 28 })
    document.body.classList.toggle('over-stage', over)
    document.body.classList.toggle('scrolled', scrollY > 40)
  }
  addEventListener('scroll', mark, { passive: true })
  mark()

  const live = canRunWebGL()
  if (!live) document.documentElement.classList.add('no-gl')
  swapConsolePosters(currentTheme())

  mountProjects()
  mountFraud()
  mountHarvest(profile)
  mountHero(profile, live)
  if (live) initHandheld(profile)
}

// ---------------------------------------------------------------------------------------------- projects & hero
// Every file here is its own chunk, fetched only when its variant is on: ?sql=<name>, ?fraud=two-checks|current|counterfeit|ridges
const SQL_3D = import.meta.glob('/shared/scenes/sql3d/{tumbler3d,switchyard3d,loop-glass,loop-machine,loop-monolith,archive}.js')
const FRAUD = import.meta.glob('/shared/scenes/fraud/{two-checks,current,counterfeit,ridges}.js')
const FRAUD_DEFAULT = 'two-checks'
/** Lets a scene place the project's stage names (.viz-tag): (index, x, y, show) in CSS pixels on the stage. */
function placeTags(el) {
  const tags = $$('.viz-tag', el)
  return (i, x, y, show) => {
    const tag = tags[i]
    if (!tag) return
    tag.style.opacity = show
    if (!show) return
    const w = tag.offsetWidth
    tag.style.transform = `translate(${clamp(x - w / 2, 12, Math.max(12, el.clientWidth - w - 12))}px, ${y - 26}px)`
  }
}

function mountProjects() {
  const f1 = $('[data-viz="f1"]')
  if (f1) {
    f1.dataset.poster = '/posters/f1-top.jpg'
    track(lazyF1(f1, { runway: f1.closest('.runway'), theme: currentTheme(), poster: themed('/posters/f1-top.jpg'), posterAlt: 'A Formula 1 car seen from above, streamlines flowing past.' }))
  }
  const tr = $('[data-viz="transit"]')
  if (tr) {
    tr.dataset.poster = '/posters/transit-route.jpg'
    const copy = $('.proj-copy', tr.closest('.proj'))
    const floor = () => copy.getBoundingClientRect().top - tr.getBoundingClientRect().top - 12
    track(lazyTransit(tr, { runway: tr.closest('.runway'), theme: currentTheme(), floor, poster: themed('/posters/transit-route.jpg'), posterAlt: 'A search spreading over a city street map, a glowing route in red and violet.' }))
  }
  const sql = $('[data-viz="sql"]')
  if (sql && !SQL_GL[sqlVariant()]) {
    // The default SQL animation is DOM/SVG/canvas (shared/p2/sqlviz/); ?sql=ribbon brings back the WebGL ribbon
    track(mountSqlViz(sql, { theme: currentTheme(), reduced: reducedMotion }))
  } else if (sql) {
    const v = sqlVariant()
    const loadSql = v === 'ribbon' ? () => import('/shared/scenes/sql/scene.js') : SQL_3D[`/shared/scenes/sql3d/${v.replace('-3d', '3d')}.js`]
    const sqlPoster = sqlVariant() === 'ribbon' ? '/posters/sql.jpg' : `/posters/sql-${sqlVariant()}.jpg`
    sql.dataset.poster = sqlPoster
    track(lazyScene(sql, loadSql, {
      runway: sql.closest('.runway'), poster: themed(sqlPoster), posterAlt: v === 'archive' ? 'An abstract 3D scene: a ribbon of light sweeps rows of glass panes, snaps, is mended in gold, and the matching panes rise into one block.' : 'An abstract 3D scene: something catches, corrects itself and runs clean.',
      scene: { theme: currentTheme(), onLabel: placeTags(sql) },
      harness: { progress: () => runwayProgress(sql.closest('.runway')) },
    }))
  }
}

function mountFraud() {
  const el = $('[data-viz="fraud"]')
  if (!el) return
  const asked = new URLSearchParams(location.search).get('fraud')
  const name = FRAUD[`/shared/scenes/fraud/${asked}.js`] ? asked : FRAUD_DEFAULT
  const load = FRAUD[`/shared/scenes/fraud/${name}.js`]
  if (!load) return
  el.dataset.poster = `/posters/fraud-${name}.jpg`
  track(lazyScene(el, load, {
    runway: el.closest('.runway'), poster: themed(el.dataset.poster), posterAlt: 'An abstract 3D scene: a stream of cards passes a ring of light. Red cards are thrown out, and a few unsure ones are examined one by one.',
    scene: { theme: currentTheme(), onLabel: placeTags(el) },
    harness: { progress: () => runwayProgress(el.closest('.runway')) },
  }))
}

// The Harvest full-bleed scene (cartridge profile fades it in behind the dive, hero profile just scrubs it)
function mountHarvest(profile) {
  const el = $('[data-viz="harvest"]')
  if (!el) return
  const run = el.closest('.runway')
  const start = profile === 'cartridge' ? 0.3 : 0
  const asked = new URLSearchParams(location.search).get('harvest') ?? 'orbit-3d'
  // A still is only shown for the scene it was taken from, so an older look never flashes up first.
  const poster = { 'orbit-3d': '/posters/harvest-orbit-3d.jpg', classic: '/posters/harvest.jpg' }[asked]
  if (poster) el.dataset.poster = poster
  // The orbit tiers import their own module; scene.js would pull in the classic scene's code as well.
  const load = /^orbit-(25|mid|3d)$/.test(asked)
    ? () => import('/shared/scenes/harvest/orbit.js').then((m) => ({ createScene: (o) => m.createOrbitScene({ ...o, tier: asked.slice(6) }) }))
    : () => import('/shared/scenes/harvest/scene.js')
  track(lazyScene(el, load, {
    runway: run, poster: poster && themed(poster), posterAlt: 'A satellite in orbit above Earth, scanning the west coast of North America with a soft beam of light.',
    scene: { look: 'full', theme: currentTheme() }, harness: { progress: () => clamp((runwayProgress(run) - start) / (1 - start)) },
  }))
}

function mountHero(profile, live) {
  const el = $('[data-viz="hero"]')
  if (!el || profile === 'hero') return // in the handheld-hero variant the hero lives on the console screen
  track(lazyScene(el, () => import('/shared/scenes/hero/scene.js'), {
    runway: el.closest('.runway'), poster: '/posters/hero.jpg', posterAlt: 'Two phosphor-green hands reaching toward each other across stippled clouds.',
    scene: { look: 'full' }, live,
    harness: { progress: () => runwayProgress(el.closest('.runway')) },
  }))
}

// ---------------------------------------------------------------------------------------------- the handheld
async function initHandheld(profile) {
  const stage = document.createElement('div')
  stage.id = 'gb-stage'
  stage.setAttribute('aria-hidden', 'true')
  document.body.appendChild(stage)

  const hero = $('#top')
  const harvest = $('[data-viz="harvest"]')?.closest('.runway')
  const contact = $('#contact')
  const narrow = () => innerWidth <= 760 || innerHeight >= innerWidth // same rule as the stacked layout in page.css
  const VIEW = 2 * 12 * Math.tan(Math.PI / 12) // world height of the console camera's view (shared/gb/scene.js: fov 30, 12 away)
  /** Size and height that fit the console between two viewport y's (px), for the stacked layout. */
  function fitBand(top, bottom, max) {
    const { extent: E } = GB_LAYOUT
    const vh = stableVh()
    const tall = E.top - E.bottom
    const unit = Math.min((VIEW * 0.8) / tall, (VIEW * (innerWidth / vh) * 0.8) / (E.w + 0.1))
    const s = Math.max(0.2, Math.min(max, ((bottom - top) / vh) * VIEW / (unit * tall)))
    return { s, y: VIEW * (0.5 - (top + bottom) / 2 / vh) - (s * unit * (E.top + E.bottom)) / 2 }
  }
  // ?exit=settle|arc|shrink|turn|face: variants of the default way the console leaves the hero (shared/p2/exit-variants.js)
  const exitParam = new URLSearchParams(location.search).get('exit')
  const exitName = profile === 'hero' && EXIT_NAMES.includes(exitParam) ? exitParam : null
  // ?sep=swap: the Cartridge Swap separator drives extra pose keys, the cartridge label, the LCD card and the canvas fade
  const swap = document.documentElement.dataset.sep === 'swap' ? await import('/shared/p2/seps/swap.js') : null

  const [{ createHarness }, { createScene, samplePose }, { createScreenTarget }, { L: GB_LAYOUT }] = await Promise.all([
    import('/shared/gl/harness.js'), import('/shared/gb/scene.js'), import('/shared/dither/pass.js'), import('/shared/gb/layout.js'),
  ])
  void samplePose
  const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - stableVh())
  const h = createHarness(stage, {
    alpha: true, antialias: true, clearAlpha: 0, maxPixelRatio: pixelRatioCap(), pointerFrom: 'window',
    progress: () => scrollY / maxScroll(),
  })
  const { THREE } = h
  const label = profile === 'cartridge' ? { title: 'HARVEST SURPRISE', subtitle: 'RICE FROM ORBIT' } : { title: 'PORTFOLIO', subtitle: 'ASHWIN PILLAI' }
  const gbs = await createScene({ THREE, renderer: h.renderer, size: h.size, track: [{ at: 0, xf: 2, y: 0, s: 1, cart: 1 }], cartridge: label, interactive: false, palette: new URLSearchParams(location.search).get('lcd') || 'ink', theme: currentTheme() })
  h.add(gbs)
  gbs.attachScreen = gbs.attachScreen.bind(gbs)
  h.start()
  window.__GB = gbs
  window.__GB_HARNESS = h

  // ---- screens: hero (hero profile) or Harvest (cartridge profile) rendered through the dither pass onto the LCD
  const screens = {}
  const importers = { hero: () => import('/shared/scenes/hero-screen/index.js').then((m) => m.variants[m.pickVariant()]()), harvest: () => import('/shared/scenes/harvest/scene.js') }
  async function lcdScene(name) {
    const mod = await importers[name]()
    const inner = await mod.createScene({ THREE, renderer: h.renderer, size: { w: 160, h: 144, dpr: 1 }, look: 'lcd' })
    return { inner, target: createScreenTarget(THREE, 160, 144) }
  }

  // ---- pose track from real section positions (rebuilt on resize / content load)
  function buildTrack() {
    const H = maxScroll()
    const vh = stableVh()
    const k = (px, pose) => ({ at: clamp(px / H), ...pose })
    const hide = { xf: 1.9, y: -0.2, z: -1, rx: 0, ry: 0.5, rz: -0.3, s: 0.7, cart: 1, fill: 0 }
    const cTop = docY(contact)
    const rest = narrow()
      ? { xf: 0, z: 0, rx: -0.04, ry: -0.08, rz: 0, cart: 1, fill: 0, ...fitBand(docY($('.links', contact)) + $('.links', contact).offsetHeight - H + 18, docY($('.foot')) - H + 4, 0.8) }
      : { xf: 0.34, y: -0.4, z: 0, rx: -0.05, ry: -0.2, rz: 0, s: 0.92, cart: 1, fill: 0 }
    const track = []
    if (profile === 'hero') {
      const hTop = docY(hero)
      const hEnd = hTop + hero.offsetHeight - vh
      const front = narrow() ? { xf: 0, ...fitBand($('.hero-copy', hero).offsetTop + $('.hero-copy', hero).offsetHeight + 30, vh - 64, 0.8) } : { xf: 0.4, y: -0.45, s: 1 }
      track.push(
        k(hTop, { ...front, z: 0, rx: -0.05, ry: -0.32, rz: 0.05, cart: 1, fill: 0 }),
        k(hTop + (hEnd - hTop) * 0.55, { ...front, z: 0.3, rx: -0.12, ry: -0.5, rz: 0.12, cart: 1, fill: 0 }),
      )
      const exit = exitName ? exitKeys(exitName, { k, vh, hEnd, front, narrow: narrow() }) : []
      if (exit.length) track.push(...exit)
      else track.push(
        k(hEnd, { xf: front.xf + 0.15, y: front.y + 0.5, z: -0.5, rx: -0.2, ry: -0.9, rz: 0.4, s: front.s * 0.7, cart: 1, fill: 0 }),
        k(hEnd + vh * 0.5, hide),
      )
    } else if (harvest) {
      const hv0 = docY(harvest)
      const hv = (f) => hv0 + f * (harvest.offsetHeight - vh)
      track.push(
        k(hv(0) - vh * 0.6, hide),
        k(hv(0), { xf: 1.7, y: -0.4, z: 0, rx: -0.1, ry: -0.9, rz: 0.5, s: 0.9, cart: 0, fill: 0 }),
        k(hv(0.09), { xf: 0.36, y: -0.35, z: 0, rx: -0.12, ry: -0.5, rz: 0.1, s: 0.95, cart: 0.2, fill: 0 }),
        k(hv(0.16), { xf: 0.04, y: -0.4, z: 0.2, rx: -0.06, ry: -0.18, rz: 0.02, s: 1, cart: 1, fill: 0 }),
        k(hv(0.23), { xf: 0, y: -0.4, z: 0.4, rx: 0, ry: 0, rz: 0, s: 1.05, cart: 1, fill: 0 }),
        k(hv(0.31), { xf: 0, y: -0.4, z: 0.4, rx: 0, ry: 0, rz: 0, s: 1.05, cart: 1, fill: 1 }),
        k(hv(0.33), { xf: 0, y: -0.4, z: 0.4, rx: 0, ry: 0, rz: 0, s: 1.05, cart: 1, fill: 1 }),
        k(hv(0.36), hide),
      )
    }
    if (swap) track.push(...swap.swapKeys({ k, hide, vh, narrow: narrow() }))
    if (narrow()) {
      // rises with the page, under the links, so it never slides across them
      track.push(k(H - vh * 1.4, hide), k(H - vh * 1.2, { ...rest, xf: hide.xf, y: rest.y - VIEW * 1.2, cart: 0.45 }))
      for (const [f, cart] of [[1.05, 0.45], [0.8, 0.5], [0.6, 0.55], [0.4, 0.65], [0.2, 0.85], [0, 1], [0, 1]]) track.push(k(H - vh * f, { ...rest, y: rest.y - VIEW * f, cart }))
    } else track.push(
      k(cTop - vh * 1.05, { ...hide, cart: 0 }),
      k(cTop - vh * 0.7, { ...rest, xf: rest.xf + 1.2, ry: 0.5, rz: -0.25, cart: 0, s: rest.s * 0.85 }),
      k(cTop - vh * 0.2, { ...rest, cart: 0.35 }),
      k(cTop + vh * 0.15, rest),
      k(H, rest),
    )
    track.sort((a, b) => a.at - b.at)
    for (let i = 1; i < track.length; i += 1) if (track[i].at <= track[i - 1].at) track[i].at = track[i - 1].at + 1e-5
    gbs.setTrack(track)
    h.invalidate()
  }
  buildTrack()
  addEventListener('resize', () => requestAnimationFrame(buildTrack))
  addEventListener('load', buildTrack)
  if (document.fonts?.ready) document.fonts.ready.then(buildTrack)
  new ResizeObserver(() => buildTrack()).observe(document.body)

  // ---- screen switching, canvas opacity, interactivity, cursor
  let wanted = null
  async function showScreen(name) {
    if (name === wanted) return
    wanted = name
    if (!name) { gbs.detachScreen(); return }
    if (!screens[name]) {
      screens[name] = lcdScene(name)
    }
    const s = await screens[name]
    if (wanted !== name) return
    gbs.attachScreen(s.inner, {
      target: s.target,
      progress: name === 'hero' ? () => runwayProgress(hero) * 0.75 : () => clamp(runwayProgress(harvest) / 0.3) * 0.12,
    })
  }
  let contactOn = false
  const contactIO = new IntersectionObserver(([e]) => {
    const on = e.isIntersecting
    gbs.interactive = on
    if (on && !contactOn) { gbs.lcd.reboot(); contactOn = true } else if (!on) contactOn = false
  }, { threshold: 0.45 })
  contactIO.observe(contact)

  let queued = false
  function onScroll() {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      let op = 1
      if (profile === 'hero') {
        const hEnd = docY(hero) + hero.offsetHeight
        const onHero = scrollY < hEnd - stableVh() * 0.2
        showScreen(onHero ? 'hero' : null)
        gbs.interactiveHero = onHero
      } else if (harvest) {
        const p = runwayProgress(harvest)
        const inRun = scrollY > docY(harvest) - stableVh() && scrollY < docY(harvest) + harvest.offsetHeight
        showScreen(inRun && p < 0.4 ? 'harvest' : null)
        if (inRun) op = 1 - smooth(0.29, 0.34, p) * (p < 0.7 ? 1 : 0)
        const full = $('[data-viz="harvest"]')
        if (full) full.style.opacity = String(profile === 'cartridge' ? smooth(0.27, 0.33, p) : 1)
      }
      if (exitName) op *= exitFade(exitName, { hEnd: docY(hero) + hero.offsetHeight - stableVh(), vh: stableVh() }, scrollY)
      if (swap) op *= swap.swapTick(gbs, scrollY, stableVh())
      stage.style.opacity = String(op)
      document.body.classList.toggle('gb-hover', Boolean(gbs.hover))
    })
  }
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('pointermove', () => { document.body.classList.toggle('gb-hover', Boolean(gbs.hover)) }, { passive: true })
  onScroll()
}

// ---------------------------------------------------------------------------------------------- easter eggs
const baseTitle = document.title
document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'come back, the undercut is still on' : baseTitle })
console.log('%cLet it happen.', 'font:italic 20px Georgia;color:#39ff88', '\nPSA: the console on the contact section hides two games. Try START, then the Konami code at the menu.')
