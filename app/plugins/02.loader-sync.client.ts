export default defineNuxtPlugin((nuxtApp) => {
  const scene = useStoryScene()
  const ready = useStoryReady()

  nuxtApp.hook('app:suspense:resolve', () => {
    reportLoadShares({ page: 1 })
  })

  watch(
    scene,
    (status) => {
      if (status === 'on') reportLoadShares({ scene: 1 })
      if (status === 'failed') reportLoadShares({ scene: 1, ready: 1 })
    },
    { immediate: true }
  )

  watch(
    ready,
    (progress) => {
      reportLoadShares({ ready: progress })
    },
    { immediate: true }
  )

  useRouter().afterEach((to) => {
    if (to.path !== '/') forceFinishLoader()
  })
})
