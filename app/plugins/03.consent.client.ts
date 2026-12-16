import { until } from '@vueuse/core'

const INTERACTION_EVENTS = ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'keydown', 'scroll'] as const

function waitForFirstInteraction(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      for (const ev of INTERACTION_EVENTS) {
        removeEventListener(ev, done, true)
      }
      resolve()
    }
    for (const ev of INTERACTION_EVENTS) {
      addEventListener(ev, done, { passive: true, capture: true })
    }
  })
}

export default defineNuxtPlugin(() => {
  const consent = useConsent()
  onNuxtReady(async () => {
    consent.choice.value = parseConsentCookie(document.cookie)
    await until(() => loaderState.state).toBe('done')
    if (consent.choice.value?.analytics) {
      return consent.startAnalytics()
    }
    if (!consent.choice.value) {
      await waitForFirstInteraction()
      if (!consent.choice.value && !consent.open.value) {
        consent.show('bar')
      }
    }
  })
})
