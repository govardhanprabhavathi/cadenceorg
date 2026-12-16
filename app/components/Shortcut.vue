<script setup lang="ts">
import { useElementSize, useWindowSize } from '@vueuse/core'
import { shortcutProgress } from '~/utils/story/timeline'

const REVEAL_SPAN = 0.55

const root = ref<HTMLElement | null>(null)
const line = ref<HTMLElement | null>(null)
const categories = useStoryCategories()
const progress = computed(() => shortcutProgress(categories.value.heights ?? 0))

const { width: lineWidth } = useElementSize(line)
const { width: winWidth } = useWindowSize()
const rideTransform = computed(() => `translateX(${(1 - 2 * progress.value) * ((winWidth.value + lineWidth.value) / 2)}px)`)

useReveal(root, () => (progress.value < 1 ? progress.value : 0), {
  lands: 7,
  lags: 0.03,
  placed: (el) => {
    const lineEl = line.value
    const travel = winWidth.value + (lineEl?.offsetWidth ?? 0)
    const rect = el.getBoundingClientRect()
    const start = lineEl ? (rect.left + rect.width / 2 - lineEl.getBoundingClientRect().left) / travel : 0
    return [start, Math.min(1, start + (REVEAL_SPAN * winWidth.value) / travel)]
  },
})

const sceneStatus = useStoryScene()
const isSceneReady = computed(() => sceneStatus.value !== 'failed')
</script>

<template>
  <section ref="root" class="shortcut" aria-labelledby="shortcut-title">
    <div class="shortcut__ride" :style="isSceneReady ? { transform: rideTransform } : undefined">
      <h2 id="shortcut-title" ref="line" class="shortcut__title" data-reveal="heading">
        Move at speed. Break the (static) mold
      </h2>
    </div>
  </section>
</template>

<style scoped>
.shortcut {
  z-index: 2;
  mix-blend-mode: difference;
  height: 100svh;
  color: var(--on-fg);
  justify-content: center;
  align-items: center;
  display: flex;
  position: relative;
  overflow: hidden;
}

.shortcut__ride {
  will-change: transform;
  flex: none;
}

.shortcut__title {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  white-space: nowrap;
}

@media (width <= 1024px) {
  .shortcut__title {
    font-size: var(--font-size-tablet-h1);
  }
}

@media (width <= 640px) {
  .shortcut__title {
    font-size: var(--font-size-mobile-h1);
  }
}
</style>
