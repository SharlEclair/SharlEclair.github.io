/**
 * Soft page scrolling: the wheel eases to a stop, and section links glide in. Touch keeps the phone's own scrolling.
 * With prefers-reduced-motion Lenis tracks the wheel 1:1 and links jump.
 *   ?scroll=native   off
 *   ?scroll=0.06     softer (0.03 to 0.3; default 0.085, lower is softer)
 */
import Lenis from 'lenis'

export function initSmoothScroll() {
  const q = new URLSearchParams(location.search)
  if (q.get('scroll') === 'native' || q.get('settle')) return // ?settle drives the scroll position itself
  const soft = Number(q.get('scroll'))
  const lenis = new Lenis({ autoRaf: true, lerp: soft >= 0.03 && soft <= 0.3 ? soft : 0.085 })

  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href*="#"]')
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const url = new URL(a.href)
    if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return
    const target = document.getElementById(decodeURIComponent(url.hash.slice(1)))
    if (!target) return
    e.preventDefault()
    if (url.hash !== location.hash) history.pushState(null, '', url.hash)
    target.focus({ preventScroll: true })
    // Far away: land just short of the section and glide the rest, so the page doesn't race through every 3D scene.
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0
    const to = target.getBoundingClientRect().top + scrollY - margin
    const away = to - scrollY
    if (Math.abs(away) > innerHeight * 2.5) lenis.scrollTo(to - Math.sign(away) * innerHeight * 0.6, { immediate: true, force: true })
    lenis.scrollTo(to, { duration: 1.1, force: true })
  })
  return lenis
}
