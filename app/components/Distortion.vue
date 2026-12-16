<script setup lang="ts">
import { DISTORTION_MODES, DISTORTION_SPEC, calmDistortionLook, evaluateDistortion, type DistortionMode } from '~/utils/story/distortion'
import { agentsProgress, distortionProgress, linearBand } from '~/utils/story/timeline'

const REVEAL_BAND: [number, number] = [0.12, 0.32]
const CONTROLS_BAND: [number, number] = [0.2, 0.32]
const MAX_AMOUNT = 300

const LABELS: Record<DistortionMode, string> = {
  off: 'Clean',
  flare: 'Halo',
  prism: 'Refract',
  bend: 'Curve',
}

const switchOptions = DISTORTION_MODES.map((m) => ({ label: LABELS[m] }))

const categories = useStoryCategories()
const fallback = useStoryFallback()

const root = ref<HTMLElement | null>(null)
const words = ref<HTMLElement | null>(null)
const scrim = ref<HTMLElement | null>(null)
const controls = ref<HTMLElement | null>(null)
const fill = ref<HTMLElement | null>(null)

const distP = computed(() => distortionProgress(categories.value.heights ?? 0))
const lightensK = computed(() => linearBand(agentsProgress(categories.value.heights ?? 0), DISTORTION_SPEC.lightens))
const current = computed(() => evaluateDistortion(distP.value))

useReveal(words, () => linearBand(distP.value, REVEAL_BAND) * (1 - lightensK.value))

const switchEdges = computed<[number, number]>(() => [current.value.mode, current.value.mode])
const amountLabel = computed(() => `${Math.round(current.value.amount)}%`)

const cssCache = new Map<HTMLElement, string>()
const applyCss = (el: HTMLElement | null, css: string) => {
  if (el && cssCache.get(el) !== css) {
    cssCache.set(el, css)
    el.style.cssText = css
  }
}
const smoothstep = (x: number) => x * x * (3 - 2 * x)

const syncVisuals = () => {
  const p = distP.value
  applyCss(root.value, `visibility:${p > 0 && lightensK.value < 1 ? 'visible' : 'hidden'};`)
  applyCss(scrim.value, `opacity:${(linearBand(p, DISTORTION_SPEC.dark) * (1 - lightensK.value)).toFixed(3)};`)
  const enterK = smoothstep(linearBand(p, CONTROLS_BAND))
  const leaveK = smoothstep(lightensK.value)
  applyCss(
    controls.value,
    `opacity:${(enterK * (1 - leaveK)).toFixed(3)};transform:translateY(${((1 - enterK) * 60 - leaveK * 40).toFixed(2)}%);`
  )
  const full = Math.min(1, current.value.amount / MAX_AMOUNT)
  applyCss(fill.value, `--full:${full.toFixed(4)};`)
}

watch([distP, lightensK], syncVisuals)
onMounted(syncVisuals)
</script>

<template>
  <section ref="root" class="distortion" aria-labelledby="distortion-title">
    <div v-if="fallback" ref="scrim" class="distortion__scrim" aria-hidden="true" />
    <div ref="words" class="distortion__words">
      <h2 id="distortion-title" class="distortion__title" data-reveal="heading">
        Warp<br>the lens
      </h2>
      <div ref="controls" class="distortion__controls">
        <AppSwitch :options="switchOptions" :edges="switchEdges" size="l" />
        <div
          class="distortion__amount"
          role="meter"
          :aria-valuenow="Math.round(current.amount)"
          aria-valuemin="0"
          :aria-valuemax="MAX_AMOUNT"
          aria-label="Intensity"
        >
          <span ref="fill" class="distortion__fill" aria-hidden="true" />
          <span class="distortion__label">Intensity</span>
          <span class="distortion__value">{{ amountLabel }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.distortion {
  height: 100svh;
  position: relative;
  overflow: hidden;
}

.distortion__scrim {
  background: var(--scrim);
  opacity: 0;
}

.distortion__scrim,
.distortion__words {
  position: absolute;
  inset: 0;
}

.distortion__title {
  will-change: transform;
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  top: 3.75rem;
  left: calc(var(--layout-margin) - 0.1875rem);
  color: var(--on-fg);
  margin: 0;
  position: absolute;
}

@media (width <= 1024px) {
  .distortion__title {
    font-size: var(--font-size-tablet-h1);
    top: 3rem;
    left: var(--layout-margin);
  }
}

@media (width <= 640px) {
  .distortion__title {
    font-size: var(--font-size-mobile-h1);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .distortion__title {
    top: 2.5rem;
  }
}

.distortion__controls {
  will-change: transform;
  bottom: 3.75rem;
  left: var(--layout-margin);
  align-items: center;
  gap: 1.375rem;
  display: flex;
  position: absolute;
}

@media (width <= 1024px) {
  .distortion__controls {
    bottom: 3rem;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .distortion__controls {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5rem;
    bottom: 2rem;
  }
}

.distortion__amount {
  border: var(--border-hairline) solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--on-fg);
  width: 17.6875rem;
  height: 4.25rem;
  box-shadow: var(--shadow-s);
  justify-content: space-between;
  align-items: center;
  padding: 0 1.5rem;
  display: flex;
  position: relative;
  overflow: hidden;
}

@media (width < 800px), (width <= 1024px) and (height < 600px) {
  .distortion__amount {
    width: 10rem;
    height: 2.4375rem;
    padding: 0 0.8125rem;
  }
}

.distortion__fill {
  --full: 0;
  width: calc((100% - 0.875rem) * var(--full));
  border-radius: var(--radius-pill);
  background: var(--field);
  position: absolute;
  top: 0.4375rem;
  bottom: 0.4375rem;
  left: 0.4375rem;
}

@media (width < 800px), (width <= 1024px) and (height < 600px) {
  .distortion__fill {
    width: calc((100% - 0.375rem) * var(--full));
    top: 0.1875rem;
    bottom: 0.1875rem;
    left: 0.1875rem;
  }
}

.distortion__label {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-control);
  color: var(--fg);
  line-height: 1.25;
  position: relative;
}

@media (width < 800px), (width <= 1024px) and (height < 600px) {
  .distortion__label {
    font-size: var(--font-size-label);
  }
}

.distortion__value {
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-value);
  color: var(--fg);
  line-height: 1;
  position: relative;
}

@media (width < 800px), (width <= 1024px) and (height < 600px) {
  .distortion__value {
    font-size: var(--font-size-meta);
  }
}
</style>
