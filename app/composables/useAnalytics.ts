const reachedSections = new Set<string>()

export function resetReachedSections() {
  reachedSections.clear()
}

export function useAnalytics() {
  const { choice } = useConsent()
  const { gtag, tagId } = useGtagRaw()

  const track = (eventName: string, params: Record<string, unknown> = {}) => {
    if (choice.value?.analytics && tagId) {
      gtag('event', eventName, params)
    }
  }

  const reach = (section: string) => {
    if (!reachedSections.has(section) && choice.value?.analytics) {
      reachedSections.add(section)
      track('reach_section', { section })
    }
  }

  return { track, reach }
}
