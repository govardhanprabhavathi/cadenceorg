import { useIntersectionObserver } from '@vueuse/core'
import type { Ref } from 'vue'

export function useMarqueePause(targetRef: Ref<HTMLElement | null>, active: () => boolean = () => true) {
  const visible = ref(false)
  useIntersectionObserver(targetRef, (entries) => {
    visible.value = !!entries.at(-1)?.isIntersecting
  })

  const playState = computed(() => (visible.value && active() ? 'running' : 'paused'))
  watch(
    [targetRef, playState],
    ([el, state]) => {
      if (el && el.style.animationPlayState !== state) {
        el.style.animationPlayState = state
      }
    },
    { immediate: true }
  )
}
