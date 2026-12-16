<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import {
  EXPORT_SPEC,
  exportEnterAngle,
  exportOutValue,
  interpolateExportShape,
} from '~/utils/story/exportRing'
import { clamp } from '~/utils/story/math'
import { exportProgress, linearBand } from '~/utils/story/timeline'

const makeOptions = (labels: string[]) => labels.map((label) => ({ label }))

const ASPECTS = makeOptions(['3:4', '4:5', '9:16', '1:1', '4:3', '16:9'])
const SIZES = makeOptions(['720p', '1080p', '2K', '4K'])
const FPS = makeOptions(['24', '25', '30', '60'])
const RING_STOPS = [2, 3, 5] as const
const FIXED_LAST: [number, number] = [3, 3]
const BANDS = ['top', 'bottom', 'left', 'right'] as const

const categories = useStoryCategories()
const jelly = useExportJelly()

const root = ref<HTMLElement | null>(null)
const words = ref<HTMLElement | null>(null)
const shapes = ref<HTMLElement | null>(null)
const controls = ref<HTMLElement | null>(null)
const title = ref<HTMLElement | null>(null)
const lower = ref<HTMLElement | null>(null)

const expP = computed(() => exportProgress(categories.value.heights ?? 0))

useReveal(words, () => linearBand(expP.value, EXPORT_SPEC.words) * (1 - linearBand(expP.value, EXPORT_SPEC.unwords)))

const aspectEdges = computed<[number, number]>(() => {
  const f = jelly.value.f
  const idx = clamp(Math.floor(f), 0, 1)
  const stop = RING_STOPS[idx]! + (RING_STOPS[idx + 1]! - RING_STOPS[idx]!) * (f - idx)
  return [stop, stop]
})

const smoothstep = (x: number) => x * x * (3 - 2 * x)
const cssCache = new Map<HTMLElement, string>()
const applyCss = (el: HTMLElement | null, css: string) => {
  if (el && cssCache.get(el) !== css) {
    cssCache.set(el, css)
    el.style.cssText = css
  }
}

let shapesHeight = 0
useResizeObserver(shapes, () => {
  shapesHeight = shapes.value?.offsetHeight ?? 0
  syncVisuals()
})

const syncVisuals = () => {
  const p = expP.value
  const { f, out } = jelly.value
  const visibleOut = clamp(1 - exportOutValue(p), 0, 1)
  const stayOpen = p < EXPORT_SPEC.out[0] || visibleOut > 0.002
  if (root.value) {
    root.value.style.visibility = p >= EXPORT_SPEC.enter[0] && stayOpen ? 'visible' : 'hidden'
  }
  const [rw, rh] = interpolateExportShape(f)
  applyCss(
    shapes.value,
    `opacity:${(linearBand(p, EXPORT_SPEC.words) * visibleOut).toFixed(3)};transform:scale(${(
      1 -
      EXPORT_SPEC.shrink * out
    ).toFixed(4)});--hole-width:${(rw * shapesHeight * Math.abs(Math.cos(exportEnterAngle(p)))).toFixed(2)}px;--hole-height:${(
      rh * shapesHeight
    ).toFixed(2)}px;`
  )

  for (const [idx, rowEl] of Array.from(controls.value?.querySelectorAll<HTMLElement>('.export__row') ?? []).entries()) {
    const enter = smoothstep(linearBand(p, EXPORT_SPEC.rows[idx]!))
    const leave = smoothstep(linearBand(p, EXPORT_SPEC.unrows[idx]!))
    applyCss(
      rowEl,
      `opacity:${(enter * (1 - leave)).toFixed(3)};transform:translateY(${((1 - enter) * 60 - leave * 40).toFixed(2)}%);`
    )
  }
}

useResizeObserver([title, lower], () => {
  const wordsEl = words.value
  if (!root.value || !wordsEl || !title.value || !lower.value) return
  const baseTop = wordsEl.offsetTop
  root.value.style.setProperty('--title-end', `${baseTop + title.value.offsetTop + title.value.offsetHeight}px`)
  root.value.style.setProperty('--lower-start', `${baseTop + lower.value.offsetTop}px`)
  root.value.style.setProperty('--lower-end', `${baseTop + lower.value.offsetTop + lower.value.offsetHeight}px`)
})

watch([expP, jelly], syncVisuals, { deep: true })
onMounted(syncVisuals)
useResizeObserver(root, syncVisuals)
</script>

<template>
  <section id="export" ref="root" class="export" aria-labelledby="export-title">
    <div class="export__frame" data-tall>
      <div class="export__formats" data-story="export-room" aria-hidden="true">
        <div ref="shapes" class="export__shapes">
          <div v-for="side in BANDS" :key="side" :class="['export__band', `export__band--${side}`]">
            <span class="export__shape export__shape--square" />
            <span class="export__shape export__shape--wide" />
          </div>
        </div>
      </div>

      <div ref="words" class="export__words">
        <h2 id="export-title" ref="title" class="export__title" data-reveal="heading">
          Stage it once.<br><span aria-hidden="true">→</span> Ship everywhere
        </h2>
        <div ref="lower" class="export__lower">
          <div ref="controls" class="export__controls" aria-hidden="true">
            <div class="export__row">
              <AppSwitch :options="ASPECTS" :edges="aspectEdges" />
            </div>
            <div class="export__row">
              <AppSwitch :options="SIZES" :edges="FIXED_LAST" />
              <AppSwitch :options="FPS" :edges="FIXED_LAST" />
              <span class="export__kinds">MP4 or WebM</span>
            </div>
          </div>
          <div class="export__copy">
            <p class="export__text" data-reveal="text">
              Tailored for showcase reels, product drops, social feeds, and interactive case studies.
            </p>
            <p class="export__text" data-reveal="text">
              Render crisp social-ready outputs, up to 4K at 60 FPS on Studio Pro.
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.export {
  visibility: hidden;
  height: 100svh;
  position: relative;
  overflow: hidden;
}

.export__frame {
  will-change: transform;
  height: 100%;
  position: relative;
}

@media (width <= 1024px) {
  .export__frame {
    height: auto;
    min-height: 100%;
  }
}

.export__formats {
  top: calc(50% - 0.75rem);
  right: var(--layout-margin);
  left: calc(var(--layout-margin) + ((100% - 2 * var(--layout-margin) - 11 * var(--grid-gutter)) / 12 + var(--grid-gutter)) * 7);
  height: 34rem;
  position: absolute;
  transform: translateY(-50%);
}

@media (width <= 1024px) {
  .export__formats {
    top: calc(var(--lower-end, 50%) + 1.5rem);
    bottom: 3rem;
    left: var(--layout-margin);
    height: auto;
    max-height: min(34rem, 100svh - 4.5rem);
    margin-top: auto;
    transform: none;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .export__formats {
    top: calc(var(--title-end, 30%) + 1rem);
    bottom: calc(100% - var(--lower-start, 70%) + 1rem);
    max-height: 14.75rem;
    margin: auto 0;
  }
}

.export__shapes {
  will-change: transform;
  opacity: 0;
}

.export__band,
.export__shapes {
  position: absolute;
  inset: 0;
}

.export__band--top {
  clip-path: inset(0 0 calc(50% + var(--hole-height, 0px) / 2) 0);
}

.export__band--bottom {
  clip-path: inset(calc(50% + var(--hole-height, 0px) / 2) 0 0 0);
}

.export__band--left {
  clip-path: inset(calc(50% - var(--hole-height, 0px) / 2) calc(50% + var(--hole-width, 0px) / 2) calc(50% - var(--hole-height, 0px) / 2) 0);
}

.export__band--right {
  clip-path: inset(calc(50% - var(--hole-height, 0px) / 2) 0 calc(50% - var(--hole-height, 0px) / 2) calc(50% + var(--hole-width, 0px) / 2));
}

.export__shape {
  will-change: transform;
  border: 1px dashed var(--fg);
  border-radius: var(--radius-xl);
  opacity: 0.35;
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

.export__shape--square {
  aspect-ratio: 1;
  height: 80.84%;
}

.export__shape--wide {
  aspect-ratio: 535.4 / 301.16;
  height: 55.36%;
}

.export__words {
  top: calc(50% - 0.75rem);
  left: var(--layout-margin);
  flex-direction: column;
  gap: 3.25rem;
  width: 40rem;
  display: flex;
  position: absolute;
  transform: translateY(-50%);
}

@media (width <= 1024px) {
  .export__words {
    width: auto;
    margin: 0 var(--layout-margin);
    padding: 3rem 0 calc(4.5rem + min(34rem, 100svh - 4.5rem));
    position: relative;
    top: auto;
    left: auto;
    transform: none;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .export__words {
    justify-content: space-between;
    gap: 16.75rem;
    min-height: 100svh;
    padding: 2rem 0 1.5rem;
  }
}

.export__title {
  will-change: transform;
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  color: var(--fg);
  margin: 0;
}

@media (width <= 1024px) {
  .export__title {
    font-size: var(--font-size-tablet-h1);
  }
}

@media (width <= 640px) {
  .export__title {
    font-size: var(--font-size-mobile-h1);
  }
}

.export__lower {
  flex-direction: column;
  gap: 3.25rem;
  display: flex;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .export__lower {
    gap: 1.25rem;
  }
}

.export__controls {
  flex-direction: column;
  align-items: flex-start;
  gap: 2.5rem;
  display: flex;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .export__controls {
    gap: 0.625rem;
  }
}

.export__row {
  will-change: transform;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.625rem;
  display: flex;
}

.export__kinds {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg);
  white-space: nowrap;
  opacity: 0.55;
  margin-left: 1.3125rem;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .export__kinds {
    margin-left: 0.25rem;
  }
}

.export__copy {
  -moz-column-gap: 2.5rem;
  grid-template-columns: 18.75rem 18.75rem;
  column-gap: 2.5rem;
  display: grid;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .export__copy {
    grid-template-columns: 1fr;
    row-gap: 0.625rem;
  }
}

.export__text {
  will-change: transform;
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  color: var(--fg);
  margin: 0;
}
</style>
