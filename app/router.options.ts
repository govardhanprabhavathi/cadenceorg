import type { RouterConfig } from '@nuxt/schema'
import { jumpScrollToY, resolveHashTargetY, smoothScrollToY } from '~/utils/story/timeline'

function focusTarget(hash: string) {
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(hash)
    if (!el) return
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1
    el.focus({ preventScroll: true })
  }, 100)
}

function waitNextPageEnd(toPath: string): Promise<boolean> {
  const nuxtApp = useNuxtApp()
  const router = useRouter()
  return new Promise((resolve) => {
    nuxtApp.hooks.hookOnce('page:loading:end', () => {
      requestAnimationFrame(() => resolve(router.currentRoute.value.path === toPath))
    })
  })
}

export default <RouterConfig>{
  async scrollBehavior(to, from, savedPosition) {
    if (!from.matched.length) {
      return { top: 0 }
    }
    if (to.path !== from.path) {
      if (!savedPosition && to.hash) {
        setPendingHash(to.hash)
      }
      if (await waitNextPageEnd(to.path)) {
        jumpScrollToY(savedPosition?.top ?? 0)
      }
      return false
    }
    if (savedPosition) return savedPosition
    if (!to.hash) {
      return !smoothScrollToY(0) && { top: 0 }
    }
    const y = resolveHashTargetY(to.hash)
    if (y === null) return { el: to.hash }
    return !smoothScrollToY(y, () => focusTarget(to.hash)) && { top: y }
  },
}
