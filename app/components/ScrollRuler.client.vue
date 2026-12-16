<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { clampRulerScrollLimit } from '~/utils/story/timeline'

const isFinePointer = useMediaQuery('(pointer: fine)')
const lenis = useLenisInstance()
const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

const { show, pressed, entered, left } = useRuler(root, canvas, {
  read: () => {
    const instance = lenis.value
    if (!instance) return null
    return {
      view: window.innerHeight,
      limit: clampRulerScrollLimit(instance.limit),
      at: instance.animatedScroll,
    }
  },
  scrollTo: (offset) => lenis.value?.scrollTo(offset),
  stopped: () => !!lenis.value?.isStopped,
})

watch(
  isFinePointer,
  (fine) => document.documentElement.classList.toggle('has-ruler', fine),
  { immediate: true }
)

watch(
  lenis,
  (instance, _, onCleanup) => {
    if (!instance) return
    onCleanup(instance.on('scroll', show))
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  document.documentElement.classList.remove('has-ruler')
})
</script>

<template>
  <div
    v-if="isFinePointer"
    ref="root"
    class="scroll-ruler"
    aria-hidden="true"
    @pointerdown="pressed"
    @pointerenter="entered"
    @pointerleave="left"
  >
    <canvas ref="canvas" class="scroll-ruler__canvas" />
  </div>
</template>

<style scoped>
.scroll-ruler {
  z-index: 90;
  cursor: pointer;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  width: 0.875rem;
  position: fixed;
  top: 0;
  bottom: 0;
  right: 0;
}

.scroll-ruler__canvas {
  pointer-events: none;
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
}
</style>
