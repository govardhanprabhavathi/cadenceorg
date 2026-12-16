const CONSENT_COOKIE = {
  name: 'cadence_consent',
  format: 1,
  maxAge: 15552000,
  site: 'cadence.io',
}

export interface ConsentChoice {
  analytics: boolean
  at: string
}

export type ConsentView = 'bar' | 'details' | null

function readCookieValue(cookieStr: string, name: string): string | undefined {
  return cookieStr
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

export function parseConsentCookie(cookieStr: string): ConsentChoice | null {
  const match = readCookieValue(cookieStr, CONSENT_COOKIE.name)?.match(
    /^(\d+)\.(yes|no)\.(\d{4}-\d{2}-\d{2})$/
  )
  if (!match || Number(match[1]) !== CONSENT_COOKIE.format) return null
  return {
    analytics: match[2] === 'yes',
    at: match[3]!,
  }
}

function resolveCookieDomain(hostname: string): string | null {
  return hostname === CONSENT_COOKIE.site || hostname.endsWith(`.${CONSENT_COOKIE.site}`)
    ? CONSENT_COOKIE.site
    : null
}

function serializeConsentCookie(analytics: boolean, date: Date, loc: Location): string {
  const domain = resolveCookieDomain(loc.hostname)
  const scope = domain ? `Path=/; Domain=${domain}` : 'Path=/'
  const secure = loc.protocol === 'https:' ? '; Secure' : ''
  return `${CONSENT_COOKIE.name}=${CONSENT_COOKIE.format}.${analytics ? 'yes' : 'no'}.${date
    .toISOString()
    .slice(0, 10)}; Max-Age=${CONSENT_COOKIE.maxAge}; ${scope}; SameSite=Lax${secure}`
}

function expiredGaCookies(cookieStr: string, loc: Location): string[] {
  const names = cookieStr
    .split(';')
    .map((s) => s.trim().split('=')[0]!)
    .filter((name) => /^_ga(_.+)?$/.test(name))
  return names.flatMap((name) => {
    const base = `${name}=; Max-Age=0; Path=/`
    return resolveCookieDomain(loc.hostname) ? [`${base}; Domain=${CONSENT_COOKIE.site}`, base] : [base]
  })
}

const consentOpener = ref<HTMLElement | null>(null)

function createGtagClient() {
  const runtime = useRuntimeConfig().public.gtag as {
    id?: string
    initCommands?: unknown[][]
    config?: Record<string, unknown>
    url?: string
  }

  const pushGtag = (...args: unknown[]) => {
    if (import.meta.client) {
      ;(window as unknown as { dataLayer?: unknown[] }).dataLayer?.push(args)
    }
  }

  const initialize = () => {
    if (!import.meta.client || !runtime?.id) return
    const win = window as unknown as { dataLayer?: unknown[] }
    win.dataLayer = win.dataLayer || []
    for (const cmd of runtime.initCommands ?? []) {
      win.dataLayer.push(cmd)
    }
    win.dataLayer.push(['js', new Date()])
    win.dataLayer.push(['config', runtime.id, runtime.config ?? {}])

    if (!document.head.querySelector('script[data-gtag]')) {
      const script = document.createElement('script')
      script.async = true
      script.src = `${runtime.url ?? 'https://www.googletagmanager.com/gtag/js'}?id=${encodeURIComponent(
        runtime.id
      )}`
      script.setAttribute('data-gtag', '')
      document.head.appendChild(script)
    }
  }

  const disableAnalytics = () => {
    if (import.meta.client && runtime?.id) {
      ;(window as unknown as Record<string, unknown>)[`ga-disable-${runtime.id}`] = true
    }
  }

  const enableAnalytics = () => {
    if (import.meta.client && runtime?.id) {
      delete (window as unknown as Record<string, unknown>)[`ga-disable-${runtime.id}`]
    }
  }

  return {
    gtag: pushGtag,
    initialize,
    disableAnalytics,
    enableAnalytics,
    tagId: runtime?.id,
  }
}

export function useConsent() {
  const choice = useState<ConsentChoice | null>('consent-choice', () => null)
  const view = useState<ConsentView>('consent-view', () => null)
  const open = useState<boolean>('consent-open', () => false)
  const { gtag, initialize, disableAnalytics, enableAnalytics, tagId } = createGtagClient()

  const show = (nextView: ConsentView) => {
    consentOpener.value =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    view.value = nextView
    open.value = true
  }

  const startAnalytics = () => {
    if (!tagId) return
    enableAnalytics()
    gtag('consent', 'update', { analytics_storage: 'granted' })
    initialize()
  }

  const stopAnalytics = () => {
    if (tagId) {
      disableAnalytics()
      gtag('consent', 'update', { analytics_storage: 'denied' })
    }
    for (const expired of expiredGaCookies(document.cookie, location)) {
      document.cookie = expired
    }
  }

  const decide = (analytics: boolean) => {
    document.cookie = serializeConsentCookie(analytics, new Date(), location)
    choice.value = parseConsentCookie(document.cookie) ?? { analytics, at: '' }
    view.value = null
    if (analytics) startAnalytics()
    else stopAnalytics()
  }

  return {
    choice,
    view,
    open,
    opener: consentOpener,
    show,
    decide,
    startAnalytics,
  }
}

export function useGtagRaw() {
  return createGtagClient()
}
