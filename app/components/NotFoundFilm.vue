<script lang="ts">
export const FILM_STRIP_CONFIG = {
  frames: 10,
  hold: 2,
  soft: 1.5,
}

export function statusToFilmTime(status: number): number {
  return Math.floor(status / 100) + (status % 100) / 100
}

export function formatTimecode(sec: number): string {
  const totalCs = Math.round(sec * 100)
  const totalSec = Math.floor(totalCs / 100)
  return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, '0')}.${String(totalCs % 100).padStart(2, '0')}`
}
</script>

<script setup lang="ts">
import { useIntersectionObserver, usePreferredReducedMotion } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'

const props = defineProps<{
  stop: number
  label: string
}>()

const { gsap } = ensureGsap()
const reduced = usePreferredReducedMotion()

const CYCLE_SPAN = FILM_STRIP_CONFIG.frames + FILM_STRIP_CONFIG.soft
const REACH = 9

const mod = (a: number, b: number) => ((a % b) + b) % b
const easeQuartArea = (u: number) => FILM_STRIP_CONFIG.soft * (u ** 3 - u ** 4 / 2)

const evalPlayPos = (phase: number) => {
  const clamped = Math.min(Math.max(phase, 0), CYCLE_SPAN)
  if (clamped < FILM_STRIP_CONFIG.soft) return easeQuartArea(clamped / FILM_STRIP_CONFIG.soft)
  if (clamped > CYCLE_SPAN - FILM_STRIP_CONFIG.soft) {
    return FILM_STRIP_CONFIG.frames - easeQuartArea((CYCLE_SPAN - clamped) / FILM_STRIP_CONFIG.soft)
  }
  return FILM_STRIP_CONFIG.soft / 2 + clamped - FILM_STRIP_CONFIG.soft
}

const timeAtElapsed = (t: number, stop: number) =>
  mod(stop + evalPlayPos(mod(t, FILM_STRIP_CONFIG.hold + CYCLE_SPAN) - FILM_STRIP_CONFIG.hold), FILM_STRIP_CONFIG.frames)

const stopIndex = Math.floor(props.stop)
const frames = Array.from({ length: 18 + FILM_STRIP_CONFIG.frames + 1 }, (_, i) => {
  const slot = mod(stopIndex + i - REACH, FILM_STRIP_CONFIG.frames)
  if (slot === stopIndex) return 0
  return slot < stopIndex ? slot + 1 : slot
})

const rootRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)
const timeRef = ref<HTMLElement | null>(null)
const visible = ref(false)

useIntersectionObserver(rootRef, (entries) => {
  visible.value = !!entries.at(-1)?.isIntersecting
})

let elapsed = 0
const tick = (_time: number, dtMs: number) => {
  if (!visible.value) return
  elapsed += Math.min(dtMs, 100) / 1000
  const current = timeAtElapsed(elapsed, props.stop)
  trackRef.value?.style.setProperty('--played', mod(current - props.stop, FILM_STRIP_CONFIG.frames).toFixed(4))
  if (timeRef.value) {
    timeRef.value.textContent = formatTimecode(current)
  }
}

watch(
  reduced,
  (pref) => {
    gsap.ticker.remove(tick)
    if (pref !== 'reduce') gsap.ticker.add(tick)
  },
  { immediate: true }
)

onBeforeUnmount(() => gsap.ticker.remove(tick))
</script>

<template>
  <div ref="rootRef" class="film" aria-hidden="true">
    <span ref="timeRef" class="film__time">{{ formatTimecode(stop) }}</span>
    <span class="film__playhead" />
    <div ref="trackRef" class="film__track" :style="{ '--reach': REACH }">
      <span class="film__ruler" />
      <div class="film__strip">
        <span v-for="(slot, idx) in frames" :key="idx" class="film__frame">
          <span v-if="slot === 0" class="film__empty">{{ label }}</span>
          <img
            v-else
            class="film__poster"
            :src="`/pictures/${slot}.webp`"
            width="720"
            height="1019"
            alt=""
            decoding="async"
            draggable="false"
          >
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.film {
  --card-w: 6.625rem;
  --card-h: 9.375rem;
  --gap: var(--space-8);
  --pill: 1.625rem;
  --pill-gap: var(--space-8);
  --ruler-h: 0.75rem;
  --ruler-gap: var(--space-10);
  --inset: var(--space-8);
  --pitch: calc(var(--card-w) + var(--gap));
  width: 100%;
  height: calc(var(--pill) + var(--pill-gap) + var(--ruler-h) + var(--ruler-gap) + var(--card-h));
  pointer-events: none;
  -webkit-user-select: none;
  user-select: none;
  position: relative;
  overflow-x: clip;
}

@media (width <= 1024px) {
  .film {
    --card-w: 9.375rem;
    --card-h: 13.25rem;
    --gap: var(--space-10);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .film {
    --card-w: 4.5rem;
    --card-h: 6.375rem;
    --gap: var(--space-6);
    --pill: 1.5rem;
    --pill-gap: var(--space-6);
    --ruler-h: 0.625rem;
    --ruler-gap: var(--space-8);
    --inset: var(--space-6);
  }
}

.film__time {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  height: var(--pill);
  padding: 0 var(--space-10);
  border-radius: var(--radius-pill);
  color: var(--on-fg);
  font-variant-numeric: tabular-nums;
  align-items: center;
  display: flex;
  top: 0;
  left: 50%;
  transform: translate(-50%);
}

.film__playhead,
.film__time {
  z-index: 1;
  background: var(--fg);
  position: absolute;
}

.film__playhead {
  top: var(--pill);
  bottom: calc(var(--space-8) * -1);
  width: 0.125rem;
  left: calc(50% - 0.0625rem);
}

.film__track {
  --played: 0;
  top: calc(var(--pill) + var(--pill-gap));
  gap: var(--ruler-gap);
  transform: translateX(calc((var(--reach) + 0.5 + var(--played)) * -1 * var(--pitch)));
  will-change: transform;
  flex-direction: column;
  display: flex;
  position: absolute;
  left: 50%;
}

.film__ruler {
  height: var(--ruler-h);
  background:
    repeating-linear-gradient(to right, var(--tick) 0 1px, transparent 1px var(--pitch)),
    repeating-linear-gradient(to right, var(--tick) 0 1px, transparent 1px calc(var(--pitch) / 4)) 0 100%/100% 50% no-repeat;
}

.film__strip {
  display: flex;
}

.film__frame {
  width: var(--pitch);
  height: var(--card-h);
  padding: 0 calc(var(--gap) / 2);
  flex: none;
}

.film__poster {
  -o-object-fit: cover;
  object-fit: cover;
  width: 100%;
}

.film__empty,
.film__poster {
  border-radius: var(--radius-s);
  height: 100%;
  display: block;
}

.film__empty {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  padding: calc(var(--inset) - 1px);
  border: 1px dashed var(--fg);
  color: var(--fg-muted);
}
</style>
