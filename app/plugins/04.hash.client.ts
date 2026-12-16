import { navigateToHash } from '~/utils/story/timeline'

export default defineNuxtPlugin((nuxtApp) => {
  const initialPlace = document.documentElement.dataset.place
  if (initialPlace) {
    setPendingHash(initialPlace)
    delete document.documentElement.dataset.place
  }

  const router = useRouter()
  const heroIn = useHeroIn()

  const applyPendingHash = () => {
    const pending = consumePendingHash()
    if (!pending || window.scrollY > 40) return
    if (router.currentRoute.value.hash === pending) {
      navigateToHash(pending)
    } else {
      router.replace({ hash: pending })
    }
  }

  watch(heroIn, (inView) => {
    if (inView) applyPendingHash()
  })

  nuxtApp.hook('page:finish', () => {
    if (router.currentRoute.value.path !== '/') {
      setTimeout(applyPendingHash, 100)
    }
  })
})
