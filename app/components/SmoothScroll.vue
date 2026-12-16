<script setup lang="ts">
import type Lenis from 'lenis'
import type { LenisOptions } from 'lenis'
import { usePreferredReducedMotion } from '@vueuse/core'
import { VueLenis } from 'lenis/vue'
import { ensureGsap } from '~/utils/gsapSetup'
import { storyLenisState } from '~/utils/story/timeline'

const TOUCH_COAST = { tau: 0.4, most: 3 }

function measureSwipeVelocity(points: Array<{ t: number; y: number }>, now: number, span = 100, stale = 80): number {
  const last = points[points.length - 1]
  if (!last || now - last.t > stale) return 0
  let i = points.findIndex((p) => p.t >= last.t - span)
  while (i > 0 && points[i]!.t >= last.t) i--
  const first = points[i]!
  return last.t > first.t ? ((first.y - last.y) / (last.t - first.t)) * 1000 : 0
}

const coastDistance = (velocity: number, viewHeight: number) =>
  Math.min(TOUCH_COAST.most * viewHeight, Math.max(-TOUCH_COAST.most * viewHeight, velocity * TOUCH_COAST.tau))

const lerpFromTau = (tau: number) => 1 / (60 * tau)

const reduced = usePreferredReducedMotion()
const isCoarsePointer = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches
const samples: Array<{ t: number; y: number }> = []
let lastMoveEvent: TouchEvent | null = null

const handleVirtualScroll = ({ event }: { event: Event }) => {
  if (!('touches' in event)) return true
  const touchEv = event as TouchEvent
  if (touchEv.type === 'touchstart') {
    samples.length = 0
    lastMoveEvent = null
  }
  if (touchEv.type === 'touchmove') {
    lastMoveEvent = touchEv
  }
  const touch = touchEv.touches[0]
  if (touch) {
    samples.push({ t: touchEv.timeStamp, y: touch.clientY })
  }
  while (samples.length && samples[0]!.t < touchEv.timeStamp - 300) {
    samples.shift()
  }
  if (touchEv.type !== 'touchend') return true
  const activeLenis = storyLenisState.lenis
  const delta = coastDistance(measureSwipeVelocity(samples, touchEv.timeStamp), window.innerHeight)
  if (activeLenis && !activeLenis.isStopped && lastMoveEvent?.defaultPrevented && delta) {
    activeLenis.scrollTo(activeLenis.targetScroll + delta, {
      programmatic: false,
      lerp: lerpFromTau(TOUCH_COAST.tau),
    })
  }
  return false
}

const WHEEL_OPTIONS: LenisOptions = {
  duration: 0.5,
  easing: (t: number) => 1 - (1 - t) ** 3,
}

const lenisOptions = computed<LenisOptions>(() => ({
  autoRaf: false,
  ...WHEEL_OPTIONS,
  smoothWheel: reduced.value !== 'reduce',
  ...(isCoarsePointer && reduced.value !== 'reduce'
    ? {
        syncTouch: true,
        virtualScroll: handleVirtualScroll,
      }
    : {}),
  allowNestedScroll: true,
}))

const vueLenisRef = shallowRef<{ lenis?: Lenis } | null>(null)
const lenisInstance = computed<Lenis | null>(() => vueLenisRef.value?.lenis ?? null)
provide(SCROLL_LENIS_KEY, lenisInstance)

const { gsap, ScrollTrigger } = ensureGsap()

watch(
  lenisInstance,
  (instance, _, onCleanup) => {
    if (!instance) return
    storyLenisState.lenis = instance
    const stopScrollSync = instance.on('scroll', ScrollTrigger.update)
    const tick = (timeSec: number) => instance.raf(timeSec * 1000)
    gsap.ticker.add(tick, false, true)
    const stopLoaderWatch = watch(
      () => loaderState.state === 'on',
      (loading) => (loading ? instance.stop() : instance.start()),
      { immediate: true }
    )
    onCleanup(() => {
      stopLoaderWatch()
      stopScrollSync()
      gsap.ticker.remove(tick)
      storyLenisState.lenis = null
    })
  },
  { immediate: true }
)

watch(
  reduced,
  (pref) => {
    storyLenisState.still = pref === 'reduce'
  },
  { immediate: true }
)
</script>

<template>
  <VueLenis ref="vueLenisRef" root :options="lenisOptions">
    <slot />
  </VueLenis>
</template>
