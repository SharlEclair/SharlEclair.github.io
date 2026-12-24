// Generates variants 07 and 08 (static HTML from shared/content.js). Run: node gen-p2.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]+$/, '')
const { person, howIWork, projects, archive, work, education, skills } = await import(pathToFileURL(`${ROOT}/shared/content.js`).href)

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const rng = (seed) => { let a = seed; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/** A section separator slot: shared/p2/seps/index.js fills it with the chosen variant (?sep=query|ghost|seam|swap|zoom|tear). */
function sep(slot) {
  return `<div class="sep" aria-hidden="true" data-slot="${slot}"></div>`
}

function tear(seed, label, variant) {
  return `<div class="tear" aria-hidden="true" data-seed="${seed}"${variant ? ` data-variant="${variant}"` : ''}${label ? ` data-label="${esc(label)}"` : ''}></div>`
}

const icon = {
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7"/></svg>',
  sun: '<svg class="i-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  moon: '<svg class="i-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/></svg>',
}

const BOOT = `<script>(function(){var d=document.documentElement;d.classList.add('js');try{var t=localStorage.getItem('portfolio-theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.dataset.theme=t}catch(e){d.dataset.theme='dark'}try{var q=new URLSearchParams(location.search),f=q.get('font')||'',m=q.get('mono')||(/plex/.test(f)?'plex':''),s=q.get('serif')||(/nineties/.test(f)?'nineties':'');if(m==='plex'){d.dataset.mono='plex';var l=document.createElement('link');l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap';document.head.appendChild(l)}if(s){d.dataset.serif=s;var u={newsreader:'g:Newsreader:opsz,wght@6..72,300..500',imbue:'g:Imbue:opsz,wght@10..100,300..500',instrument:'g:Instrument+Serif',playfair:'g:Playfair:opsz,wght@5..1200,300..500',gambarino:'f:gambarino@400',melodrama:'f:melodrama@400'}[s];if(typeof u==='string'){var k=document.createElement('link');k.rel='stylesheet';k.href=(u[0]==='g'?'https://fonts.googleapis.com/css2?family=':'https://api.fontshare.com/v2/css?f[]=')+u.slice(2)+'&display=swap';document.head.appendChild(k)}}}catch(e){}})()</script>`

function head(title, id, extra = '') {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(person.name)}. ${esc(person.tagline)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
${BOOT}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400..700&family=Geist+Mono:wght@400..700&family=Geist+Pixel:ELSH@0..100&display=swap">
<link rel="stylesheet" href="/shared/ui/base.css">
<link rel="stylesheet" href="/shared/p2/page.css">
<link rel="stylesheet" href="/shared/ui/fonts.css">
${extra}
</head>`
}

function topbar(id, home = true) {
  const p = home ? '' : `/variants/${id}/index.html`
  return `<a class="skip-link" href="#main">Skip to content</a>
<header class="top">
<a class="brand" href="${p}#top">${esc(person.name)}</a>
<nav aria-label="Sections" id="site-nav"><ul>
<li><a href="${p}#approach">How I work</a></li>
<li><a href="${p}#projects">Projects</a></li>
<li><a href="${p}#experience">Experience</a></li>
<li><a href="${p}#contact">Contact</a></li>
</ul></nav>
<a class="ibtn" href="mailto:${person.email}" aria-label="Email ${person.email}">${icon.mail}</a>
<button class="ibtn" type="button" data-theme-toggle aria-label="Switch theme">${icon.sun}${icon.moon}</button>
<button class="menu-btn" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button>
</header>`
}

function project(p, i, profile) {
  const viz = { 'f1-pitwall': 'f1', 'transit-desert': 'transit', 'sql-agent': 'sql', 'fraud-investigator': 'fraud', 'harvest-surprise': 'harvest' }[p.id]
  const runway = 200
  const facts = p.facts?.length ? `<ul class="facts" role="list">${p.facts.map(([k, v]) => `<li><b>${esc(v)}</b><span>${esc(k)}</span></li>`).join('')}</ul>` : ''
  const stack = `<ul class="stack" role="list">${p.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`
  const repo = p.repo ? `<a class="repo" href="${p.repo}" target="_blank" rel="noopener">Source on GitHub ↗</a>` : ''
  const cap = p.animationCaption ? `<p class="caption">${esc(p.animationCaption)}</p>` : ''
  return `<article class="proj runway" id="${p.id}" tabindex="-1" data-project="${viz}" style="--runway:${runway}vh" aria-labelledby="${p.id}-h">
<div class="stage">
<div class="proj-viz" data-viz="${viz}">${(p.stages ?? []).map((s) => `<span class="viz-tag" aria-hidden="true">${esc(s)}</span>`).join('')}</div>
<div class="proj-scrim"></div>
<div class="proj-copy">
<p class="kicker">${String(i + 1).padStart(2, '0')} / ${esc(p.kind)} / ${esc(p.year)}</p>
<h3 id="${p.id}-h">${esc(p.title)}</h3>
<p>${esc(p.summary)}</p>
${facts}${stack}${cap}${repo}
</div>
</div>
</article>`
}

function job(j) {
  return `<article class="job"><h3>${esc(j.role)}</h3><time>${esc(j.dates)}</time><p class="org">${esc(j.org)}${j.note ? ' · ' + esc(j.note) : ''}</p><ul>${j.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></article>`
}

function page(id, profile) {
  const heroHero = profile === 'cartridge'
  const hero = heroHero
    ? `<section id="top" class="hero runway" tabindex="-1" aria-labelledby="hero-h" style="--runway:200vh">
<div class="stage">
<div class="hero-viz" data-viz="hero"></div>
<div class="hero-scrim"></div>
<div class="hero-copy">
<h1 id="hero-h">${esc(person.name)}</h1>
<p class="tagline">${esc(person.tagline)}</p>
<p class="meta"><b>${esc(person.role)}</b> / ${esc(person.location)}</p>
</div>
<p class="cue">Scroll</p>
</div>
</section>`
    : `<section id="top" class="hero runway hero--console" tabindex="-1" aria-labelledby="hero-h" style="--runway:150vh">
<div class="stage">
<div class="hero-copy">
<h1 id="hero-h">${esc(person.name)}</h1>
<p class="tagline">${esc(person.tagline)}</p>
<p class="meta"><b>${esc(person.role)}</b> / ${esc(person.location)}</p>
</div>
<picture class="gb-still"><source media="(min-width: 761px) and (min-aspect-ratio: 1001/1000)" data-srcset="/posters/console-hero.webp"><img class="gb-poster hero-poster" data-src="/posters/gameboy-hero.jpg" alt="A translucent handheld console with a cartridge labelled Portfolio." width="560" height="863"></picture>
<p class="cue">Scroll</p>
</div>
</section>`

  const projs = projects.map((p, i) => project(p, i, profile)).join('\n')
  return `${head(`${person.name} | ${person.role.replace(/\b\w/g, (c) => c.toUpperCase())}`, id)}
<body data-profile="${profile}">
${topbar(id)}
<main id="main" tabindex="-1">
${hero}
<section id="approach" class="approach" tabindex="-1" aria-labelledby="approach-h">
<h2 id="approach-h" class="serif-caps">How I<br>work</h2>
<div class="copy">${howIWork.paragraphs.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
</section>
${sep(1)}
<section id="projects" tabindex="-1" aria-labelledby="projects-h">
<div class="projects-head"><h2 id="projects-h" class="serif-caps">Projects</h2>
<ol class="index" role="list">${projects.map((p, i) => `<li><a href="#${p.id}"><span>${String(i + 1).padStart(2, '0')}</span><b>${esc(p.title)}</b><small>${esc(p.kind)}</small></a></li>`).join('')}</ol>
<a class="all" href="/variants/${id}/projects.html">View all ${projects.length + archive.length} projects</a></div>
${projs}
</section>
${sep(2)}
<section id="experience" class="xp" tabindex="-1" aria-labelledby="xp-h">
<div class="group"><h2 id="xp-h" class="serif-caps">Work</h2>${work.map(job).join('')}</div>
<div class="group"><h2 class="serif-caps">Education</h2>${education.map(job).join('')}</div>
<div class="group"><h2 class="serif-caps">Skills</h2><dl class="skills">${skills.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div>
</section>
<section id="contact" class="contact" tabindex="-1" aria-labelledby="contact-h">
<div class="contact-copy">
<h2 id="contact-h" class="serif-caps">Say hello</h2>
<ul class="links" role="list">
<li><a href="mailto:${person.email}">${esc(person.email)}<small>Email</small></a></li>
<li><a href="${person.linkedin.url}" target="_blank" rel="noopener">${esc(person.linkedin.label)}<small>${esc(person.linkedin.url.split('/').pop())}</small></a></li>
<li><a href="${person.github.url}" target="_blank" rel="noopener">${esc(person.github.label)}<small>${esc(person.github.handle)}</small></a></li>
</ul>
<p class="hint">Or use the console: <kbd>↑</kbd> <kbd>↓</kbd> to choose, <kbd>Enter</kbd> to open. <kbd>Q</kbd> starts a hidden game.</p>
</div>
<picture class="gb-still"><source media="(min-width: 761px) and (min-aspect-ratio: 1001/1000)" data-srcset="/posters/console-contact.webp"><img class="gb-poster contact-poster" data-src="/posters/gameboy-contact.jpg" alt="A translucent handheld console showing the contact menu: email, LinkedIn and GitHub." width="560" height="1053"></picture>
</section>
</main>
<footer class="foot"><span>${esc(person.name)} · ${esc(person.location)}</span><span>Built with three.js</span></footer>
<script type="module" src="/variants/${id}/main.js"></script>
</body>
</html>
`
}

function arcRow(p, home) {
  const stack = p.stack ? `<ul class="stack" role="list">${p.stack.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''
  const links = [home && `<a class="arc-link" href="${home}">View project</a>`, p.repo && `<a class="arc-link" href="${p.repo}" target="_blank" rel="noopener">GitHub ↗</a>`].filter(Boolean).join('')
  return `<article class="arc-row"><div><h2>${esc(p.title)}</h2><p class="kind">${esc(p.kind)}, ${esc(p.year)}</p></div><div><p>${esc(p.summary ?? p.line)}</p>${stack}${links && `<p class="arc-links">${links}</p>`}</div></article>`
}

function archivePage(id) {
  return `${head(`Projects | ${person.name}`, id)}
<body>
${topbar(id, false)}
<main id="main" tabindex="-1" class="archive">
<h1 class="serif-caps">All projects</h1>
${projects.map((p) => arcRow(p, `/variants/${id}/index.html#${p.id}`)).join('')}
${archive.map((p) => arcRow(p)).join('')}
</main>
<footer class="foot"><a href="/variants/${id}/index.html">Back to the portfolio</a></footer>
<script type="module">
import { initThemeToggle } from '/shared/ui/theme.js'
import { initDisclosure } from '/shared/ui/nav.js'
import { initSmoothScroll } from '/shared/ui/smooth.js'
initSmoothScroll()
initThemeToggle(document.querySelector('[data-theme-toggle]'))
initDisclosure(document.querySelector('.menu-btn'), document.querySelector('.top nav'))
</script>
</body>
</html>
`
}

for (const [id, profile] of [['08-handheld-hero', 'hero']]) {
  const dir = `${ROOT}/variants/${id}`
  mkdirSync(dir, { recursive: true })
  writeFileSync(`${dir}/index.html`, page(id, profile))
  writeFileSync(`${dir}/projects.html`, archivePage(id))
  writeFileSync(`${dir}/main.js`, `import { initPage } from '/shared/p2/page.js'\ninitPage({ profile: '${profile}' })\n`)
  console.log('wrote', id)
  // The site root is this variant, with links that stay at the root
  if (id === '08-handheld-hero') {
    const atRoot = (html) => html.replaceAll(`/variants/${id}/index.html#`, '/#').replaceAll(`/variants/${id}/index.html"`, '/"').replaceAll(`/variants/${id}/projects.html`, '/projects.html')
    writeFileSync(`${ROOT}/index.html`, atRoot(page(id, profile)))
    writeFileSync(`${ROOT}/projects.html`, atRoot(archivePage(id)))
    console.log('wrote / and /projects.html')
  }
}
