import { isAppUrl } from '~/composables/useStory'

const SOCIAL_PATTERNS: Array<[RegExp, string]> = [
  [/^https:\/\/(www\.)?(x|twitter)\.com\//, 'x'],
  [/^https:\/\/(www\.)?instagram\.com\//, 'instagram'],
  [/^https:\/\/(www\.)?threads\.(net|com)\//, 'threads'],
]

const NAV_PLACES = new Set(['nav', 'menu', 'footer'])
const TRACKED_SELECTORS: Array<[string, string]> = [
  ['#pricing', 'pricing'],
  ['[data-story="start"]', 'start'],
  ['.app-footer', 'footer'],
]

function parsePricingParams(href: string): Record<string, unknown> {
  const match = href.match(/[?&]upgrade=(month|year)\b/)
  if (match) return { plan: 'pro', billing: match[1] }
  return { plan: /[?&]signin\b/.test(href) ? 'free' : 'guest' }
}

function classifyLinkEvent(
  href: string,
  place: string,
  appUrl: string
): { name: string; params: Record<string, unknown> } | null {
  if (!href) return null
  if (isAppUrl(href, appUrl)) {
    if (place === 'pricing') return { name: 'choose_plan', params: parsePricingParams(href) }
    return {
      name: /[?&]signin\b/.test(href) ? 'sign_in' : 'open_app',
      params: { place },
    }
  }
  if (href.startsWith('mailto:')) {
    return { name: 'contact', params: { place } }
  }
  const social = SOCIAL_PATTERNS.find(([pattern]) => pattern.test(href))?.[1]
  if (social) return { name: 'social', params: { network: social, place } }
  if (href.startsWith('/') && NAV_PLACES.has(place)) {
    return { name: 'nav_click', params: { target: href, place } }
  }
  return null
}

function detectPlace(el: Element): string {
  if (el.closest('.app-menu')) return 'menu'
  if (el.closest('.app-nav')) return 'nav'
  if (el.closest('.app-footer')) return 'footer'
  const section = el.closest<HTMLElement>('section')
  return section?.dataset.story || section?.id || section?.classList[0] || 'page'
}

export default defineNuxtPlugin((nuxtApp) => {
  const { track, reach } = useAnalytics()
  const { appUrl } = useRuntimeConfig().public

  addEventListener(
    'click',
    (ev) => {
      const link = (ev.target as Element | null)?.closest?.('a[href]')
      if (!link) return
      const event = classifyLinkEvent(link.getAttribute('href') ?? '', detectPlace(link), appUrl)
      if (event) track(event.name, event.params)
    },
    { capture: true, passive: true }
  )

  let observer: IntersectionObserver | null = null
  nuxtApp.hook('page:finish', () => {
    observer?.disconnect()
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const section = TRACKED_SELECTORS.find(([sel]) => entry.target.matches(sel))?.[1]
          if (section) reach(section)
        }
      },
      { threshold: 0.25 }
    )
    for (const [sel] of TRACKED_SELECTORS) {
      for (const el of document.querySelectorAll(sel)) observer.observe(el)
    }
  })

  useRouter().afterEach((to, from) => {
    if (to.path !== from.path) resetReachedSections()
  })
})
