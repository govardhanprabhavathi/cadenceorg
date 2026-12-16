<script setup lang="ts">
import { usePreferredReducedMotion, useResizeObserver } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { RULER_CONFIG, thumbMiddle } from '~/utils/rulerCanvas'
import {
  PANEL_SPEC,
  backdropIndex,
  evaluateEditorLayout,
  interpolatePanelRest,
  stepAtAgentTime,
} from '~/utils/story/customizationAndAgents'
import {
  AT_CUSTOMIZATION,
  AT_DISTORTION,
  SECTION_LENGTHS,
  customizationProgress,
  linearBand,
  mapUnitsToScroll,
  smoothScrollToY,
  stepSlotFromStep,
  storyStageMetrics,
  unitHeightPx,
} from '~/utils/story/timeline'

const STEPS = [
  { title: 'Swap the artwork', text: 'Place your images or clips on any card while preserving timing.' },
  { title: 'Layer studio type', text: 'Set headlines or vector marks across 1,900+ fonts with crisp cues.' },
  { title: 'Tone the stage', text: 'Shift cleanly from neutral paper matte tones to saturated backdrops.' },
  { title: 'Chain sequences', text: 'Stitch distinct camera rigs into one reel with dynamic cuts.' },
] as const

const TYPE_ENTER: [number, number] = [1.3, 1.75]
const TYPE_LEAVE: [number, number] = [4, 4.3]
const STEPS_LEAVE: [number, number] = [4, 4.5]
const MORE_ENTER: [number, number] = [4.5, 5.9]
const MORE_LEAVE: [number, number] = [6.2, 6.95]
const SWATCHES = ['black', 'cream', 'purple', 'red'] as const

const swatchTargetStep = (idx: number) =>
  idx ? PANEL_SPEC.backs[idx - 1]![1] + 0.03 : PANEL_SPEC.backs[0]![0] - 0.03

const CLIPS = [
  { names: ['Orbit', 'Ribbon'], length: '6.00s', pictures: [9, 1, 2, 3], comes: [-0.4, -0.05] as [number, number] },
  { names: ['Halo'], length: '5.20s', pictures: [8, 4, 6, 2], comes: [3.3, 3.55] as [number, number] },
  { names: ['Matrix'], length: '8.00s', pictures: [5, 7, 3, 1], comes: [4.45, 4.75] as [number, number] },
]

const SPRING_STIFFNESS = 9
const STEP_NUDGE = 0.03
const FADE_EDGE_PX = 80
const SWAP_DECK_AT = (PANEL_SPEC.lays[0] + PANEL_SPEC.lays[1]) / 2

const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const softCap = (x: number, cap: number, knee: number) =>
  knee <= 0 ? Math.min(x, cap) : x <= cap - knee ? x : x >= cap + knee ? cap : cap - (cap + knee - x) ** 2 / (4 * knee)

const { gsap } = ensureGsap()
const sceneStatus = useStoryScene()
const fallback = useStoryFallback()
const categories = useStoryCategories()
const reduced = usePreferredReducedMotion()
const { track } = useAnalytics()

const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const steps = ref<HTMLElement | null>(null)
const canvas = ref<HTMLElement | null>(null)
const type = ref<HTMLElement | null>(null)
const dark = ref<HTMLElement | null>(null)
const timeline = ref<HTMLElement | null>(null)
const trackEl = ref<HTMLElement | null>(null)
const view = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const later = ref<HTMLElement | null>(null)
const headline = ref<HTMLElement | null>(null)
const picture = ref<HTMLImageElement | null>(null)

const custom = computed(() => customizationProgress(categories.value.heights ?? 0))
const activeStep = ref(0)
watch(
  () => custom.value.step,
  (step) => {
    activeStep.value = stepSlotFromStep(step, activeStep.value)
  }
)

const stepsVisible = computed(() => linearBand(custom.value.comes, PANEL_SPEC.rises) * (1 - linearBand(custom.value.step, STEPS_LEAVE)))
const typeVisible = () => linearBand(custom.value.step, TYPE_ENTER) * (1 - linearBand(custom.value.step, TYPE_LEAVE))

useReveal(steps, () => stepsVisible.value)
useReveal(type, typeVisible)
useReveal(dark, typeVisible)
useReveal(headline, () => linearBand(custom.value.step, MORE_ENTER) * (1 - linearBand(custom.value.step, MORE_LEAVE)), {
  scatter: true,
})

const deckLabelIdx = computed(() => (custom.value.step < SWAP_DECK_AT ? 0 : 1))

const scrollToStep = (unitOffset: number) => {
  const unit = storyStageMetrics.unit || unitHeightPx(window.innerHeight)
  const units = AT_CUSTOMIZATION + SECTION_LENGTHS.custom + unitOffset * SECTION_LENGTHS.step
  smoothScrollToY(Math.round(mapUnitsToScroll(units, storyStageMetrics.tall, unit) * unit))
}

const pickStep = (label: string, unitOffset: number) => {
  track('pick_step', { step: label })
  scrollToStep(unitOffset)
}

const panelRect = { left: 0, top: 0, width: 0, height: 0 }
const laterRect = { left: 0, top: 0, width: 0, height: 0 }
const viewSize = { width: 0, height: 0 }
const cssCache = new Map<HTMLElement, string>()

const applyCss = (el: HTMLElement | null | undefined, css: string) => {
  if (el && cssCache.get(el) !== css) {
    cssCache.set(el, css)
    el.style.cssText = css
  }
}

const px = (n: number) => `${n.toFixed(2)}px`
const rectCss = (r: { left: number; top: number; width: number; height: number }) =>
  `left:${px(r.left)};top:${px(r.top)};width:${px(r.width)};height:${px(r.height)};`

let cachedStageCss = ''

const renderOverlay = () => {
  if (!viewSize.width) return
  const { comes, step } = custom.value
  const currentPanel = interpolatePanelRest(panelRect, laterRect, step)
  applyCss(picture.value, `${rectCss(currentPanel)}--rounded:${px((currentPanel.width * 20) / 755)};`)
  if (sceneStatus.value === 'failed') return

  const sectionVis = comes > 0 && (categories.value.heights ?? 0) < AT_DISTORTION ? 'visible' : ''
  if (root.value && root.value.style.visibility !== sectionVis) {
    root.value.style.visibility = sectionVis
  }

  const editor = evaluateEditorLayout(viewSize, currentPanel, comes, step)
  const visCss = comes > 0 ? 'visible' : 'hidden'
  applyCss(panel.value, `visibility:${visCss};`)

  const visibleInView = (r: { left: number; top: number; width: number; height: number }) =>
    r.left < viewSize.width && r.top < viewSize.height && r.left + r.width > 0 && r.top + r.height > 0

  const pastCut = (categories.value.heights ?? 0) >= AT_DISTORTION
  if (!pastCut || !cachedStageCss) {
    cachedStageCss = `${rectCss(editor.stage)}--size:${px(editor.stage.width * 0.13)};`
  }
  applyCss(canvas.value, `${cachedStageCss}${typeVisible() > 0 && !pastCut ? '' : 'visibility:hidden;'}`)

  const [blackIn, creamIn] = PANEL_SPEC.backs.map((band) => smoothstep(linearBand(step, band)))
  const darkClip = `inset(${((1 - blackIn!) * 100).toFixed(3)}% 0 ${(creamIn! * 100).toFixed(3)}% 0)`
  if (dark.value && dark.value.style.clipPath !== darkClip) {
    dark.value.style.clipPath = darkClip
  }

  const showTimeline = visibleInView(editor.track) && step < stepAtAgentTime(PANEL_SPEC.agents.moves)
  applyCss(
    timeline.value,
    showTimeline ? `${rectCss(editor.panel)}visibility:${visCss};--rounded:${px((editor.panel.width * 20) / 755)};` : 'display:none;'
  )
  if (pastCut && cssCache.get(timeline.value!) === 'display:none;') return

  applyCss(
    trackEl.value,
    `${rectCss({ ...editor.track, left: editor.track.left - editor.panel.left, top: editor.track.top - editor.panel.top })}--track:${px(editor.track.height)};`
  )

  const clipScales = CLIPS.map((clip) => smoothstep(linearBand(step, clip.comes)))
  const totalScale = Math.max(1, clipScales.reduce((acc, val) => acc + val, 0))
  for (const [idx, clipEl] of Array.from(trackEl.value?.querySelectorAll<HTMLElement>('.customization__clip') ?? []).entries()) {
    const startPct = (clipScales.slice(0, idx).reduce((acc, val) => acc + val, 0) / totalScale) * 100
    const widthPct = (clipScales[idx]! / totalScale) * 100
    applyCss(
      clipEl,
      `left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;visibility:${widthPct > 0 ? 'visible' : 'hidden'};`
    )
  }

  const ringStep = backdropIndex(step)
  applyCss(
    steps.value?.querySelector<HTMLElement>('.customization__ring') ?? null,
    `transform:translateX(calc(${ringStep.toFixed(4)} * (var(--swatch) + var(--swatch-gap))));`
  )
}

watch(custom, renderOverlay)

const stepMetrics = reactive({
  tops: [] as number[],
  heights: [] as number[],
  list: 0,
  view: 0,
  ruler: 0,
  unit: 1,
})
const stepSpring = { place: activeStep.value, pace: 0 }

const topAt = (arr: number[], pos: number) => {
  const i = Math.max(0, Math.min(arr.length - 1, Math.floor(pos)))
  const next = Math.min(arr.length - 1, i + 1)
  return arr[i]! + (arr[next]! - arr[i]!) * (pos - i)
}

const opCache: string[] = []
let lastListTransform = ''
let lastViewFade = ''

const gapAt = (y: number) => {
  for (const [idx, top] of stepMetrics.tops.entries()) {
    const end = top + stepMetrics.heights[idx]!
    if (top < y && y < end) return Math.min(y - top, end - y)
  }
  return 0
}

const renderSteps = () => {
  const listEl = list.value
  if (!listEl || !stepMetrics.tops.length) return
  const pos = stepSpring.place
  const overflow = stepMetrics.list - stepMetrics.view
  const lastTop = stepMetrics.tops[stepMetrics.tops.length - 1]!
  const prevStop = Math.max(0, ...stepMetrics.tops.filter((t) => t < overflow))
  const midGap = (lastTop - stepMetrics.tops[0]!) / (stepMetrics.tops.length - 1) / 2
  const knee = Math.max(0, Math.min(midGap, overflow - prevStop, lastTop - overflow))
  const shift = Math.max(0, softCap(topAt(stepMetrics.tops, pos), overflow, knee))
  const transform = shift > 0 ? `translateY(${(-shift).toFixed(2)}px)` : ''
  if (transform !== lastListTransform) {
    lastListTransform = transform
    listEl.style.transform = transform
  }

  const maxFade = FADE_EDGE_PX * stepMetrics.unit
  const fades = [shift, shift + stepMetrics.view].map((y) => Math.min(maxFade, gapAt(y)))
  const fadeKey = fades.map((v) => `${v.toFixed(1)}px`).join(' ')
  if (fadeKey !== lastViewFade && view.value) {
    lastViewFade = fadeKey
    view.value.style.setProperty('--fade-top', `${fades[0]!.toFixed(1)}px`)
    view.value.style.setProperty('--fade-bottom', `${fades[1]!.toFixed(1)}px`)
  }

  for (const [idx, el] of Array.from(listEl.querySelectorAll<HTMLElement>('.customization__step')).entries()) {
    const op = (1 - 0.3 * Math.min(1, Math.abs(idx - pos))).toFixed(3)
    if (opCache[idx] !== op) {
      opCache[idx] = op
      el.style.opacity = op
    }
  }
}

const rulerMiddle = computed(() =>
  stepMetrics.ruler ? thumbMiddle(custom.value.step / STEPS.length, stepMetrics.ruler, RULER_CONFIG.least * stepMetrics.unit) : null
)

const readBox = (el: HTMLElement) => ({
  left: el.offsetLeft,
  top: el.offsetTop,
  width: el.offsetWidth,
  height: el.offsetHeight,
})

useResizeObserver(root, () => {
  const rootEl = root.value
  const listEl = list.value
  const viewEl = view.value
  const rulerEl = steps.value?.querySelector<HTMLElement>('.customization__ruler')
  if (!rootEl || !listEl || !viewEl || !rulerEl) return
  const stepEls = Array.from(listEl.querySelectorAll<HTMLElement>('.customization__step'))
  stepMetrics.tops = stepEls.map((el) => el.offsetTop)
  stepMetrics.heights = stepEls.map((el) => el.offsetHeight)
  stepMetrics.list = listEl.offsetHeight
  stepMetrics.view = viewEl.clientHeight
  stepMetrics.ruler = rulerEl.offsetHeight
  stepMetrics.unit = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
  if (panel.value) {
    rootEl.style.setProperty('--panel', `${panel.value.offsetWidth}px`)
    Object.assign(panelRect, readBox(panel.value))
  }
  if (later.value) Object.assign(laterRect, readBox(later.value))
  viewSize.width = rootEl.clientWidth
  viewSize.height = rootEl.clientHeight
  cssCache.clear()
  renderSteps()
  renderOverlay()
})

const tickSteps = (_time: number, dtMs: number) => {
  const target = activeStep.value
  if (stepSpring.place === target && stepSpring.pace === 0) return
  if (reduced.value === 'reduce') {
    stepSpring.place = target
    stepSpring.pace = 0
  } else {
    const dt = Math.min(0.1, dtMs / 1000)
    const err = stepSpring.place - target
    const slope = stepSpring.pace + SPRING_STIFFNESS * err
    const decay = Math.exp(-9 * dt)
    stepSpring.place = target + (err + slope * dt) * decay
    stepSpring.pace = (stepSpring.pace - SPRING_STIFFNESS * slope * dt) * decay
    if (Math.abs(stepSpring.place - target) < 1e-4 && Math.abs(stepSpring.pace) < 0.001) {
      stepSpring.place = target
      stepSpring.pace = 0
    }
  }
  renderSteps()
}

onMounted(() => gsap.ticker.add(tickSteps))
onBeforeUnmount(() => gsap.ticker.remove(tickSteps))
</script>

<template>
  <section id="how-it-works" ref="root" class="customization" aria-labelledby="customization-title">
    <h2 id="customization-title" class="sr-only">Make it your own in the editor</h2>

    <div ref="panel" class="customization__panel" data-story="panel" aria-hidden="true" />
    <div ref="later" class="customization__later" data-story="panel-later" aria-hidden="true" />

    <img
      v-if="fallback"
      ref="picture"
      class="customization__picture"
      src="/customization/panel-still.webp"
      width="2016"
      height="1864"
      alt=""
      decoding="async"
    >

    <template v-else>
      <div ref="canvas" class="customization__canvas" aria-hidden="true">
        <div ref="type" class="customization__words">
          <p class="customization__type" data-reveal="heading">New edition</p>
        </div>
        <div ref="dark" class="customization__words">
          <p class="customization__type customization__type--dark" data-reveal="heading">New edition</p>
        </div>
      </div>

      <div ref="timeline" class="customization__timeline" aria-hidden="true">
        <div ref="trackEl" class="customization__track">
          <div v-for="(clip, ci) in CLIPS" :key="clip.names[0]" class="customization__clip">
            <img
              v-for="(pic, pi) in clip.pictures"
              :key="pi"
              class="customization__frame"
              :src="`/pictures/${pic}.webp`"
              alt=""
              decoding="async"
            >
            <span class="customization__label">{{ clip.names[ci === 0 ? deckLabelIdx : 0] }}</span>
            <span class="customization__length">{{ clip.length }}</span>
          </div>
        </div>
      </div>
    </template>

    <div ref="steps" class="customization__steps">
      <AppRuler class="customization__ruler" :middle="rulerMiddle" :grown="stepsVisible" />
      <div ref="view" class="customization__view">
        <ol ref="list" class="customization__list">
          <li
            v-for="(step, idx) in STEPS"
            :key="step.title"
            class="customization__step"
            :aria-current="idx === activeStep || undefined"
          >
            <button type="button" class="customization__pick" @click="pickStep(step.title, idx + STEP_NUDGE)">
              <span class="customization__index" data-reveal="block">
                <span class="customization__number">{{ String(idx + 1).padStart(2, '0') }}</span>
              </span>
              <span class="customization__copy">
                <span class="customization__name" data-reveal="text">{{ step.title }}</span>
                <span class="customization__text" data-reveal="text">{{ step.text }}</span>
              </span>
            </button>

            <span v-if="idx === 2" class="customization__swatches" data-reveal="block">
              <span class="customization__colours">
                <button
                  v-for="(bg, bi) in SWATCHES"
                  :key="bg"
                  type="button"
                  class="customization__swatch"
                  :aria-label="`${bg[0]!.toUpperCase()}${bg.slice(1)} background`"
                  :style="{ backgroundImage: `url(/customization/${bg}.webp)` }"
                  @click="pickStep(`${bg} background`, swatchTargetStep(bi))"
                />
                <span class="customization__ring" />
              </span>
            </span>
          </li>
        </ol>
      </div>
    </div>

    <h2 ref="headline" class="customization__more">
      <span class="customization__line" data-reveal="heading">
        <span class="customization__arrow" data-reveal-whole data-reveal-lead aria-hidden="true">→</span> Begin with
      </span>
      <span class="customization__line customization__line--in" data-reveal="heading">sculpted<br>motion</span>
      <span class="customization__line customization__line--right" data-reveal="heading">and<br>shape it</span>
      <span class="customization__line customization__line--end" data-reveal="heading">distinctly<br>(yours)</span>
    </h2>
  </section>
</template>

<style scoped>
.customization {
  --panel: 47.1875rem;
  --rounded: calc(var(--panel) * 20 / 755);
  height: 100svh;
  position: relative;
  overflow: hidden;
}

@media (width <= 1024px) and (height >= 608px), (width <= 640px) and (aspect-ratio <= 1) {
  .customization {
    padding: 2rem var(--layout-margin) 1.625rem;
    flex-direction: column;
    display: flex;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .customization {
    padding: 1rem var(--layout-margin);
  }
}

.customization__panel {
  top: 0;
  bottom: 0;
  left: var(--layout-margin);
  width: min(7 * (100% - 2 * var(--layout-margin) - 11 * var(--grid-gutter)) / 12 + 6 * var(--grid-gutter), max(20.6875rem, (100svh - 4.375rem) * 755 / 698));
  aspect-ratio: 755 / 698;
  visibility: hidden;
  margin: auto 0;
  position: absolute;
}

@media (width <= 1024px) and (height >= 608px), (width <= 640px) and (aspect-ratio <= 1) {
  .customization__panel {
    flex: none;
    width: min(100%, 108.166svh - 20.4164rem);
    margin: 0 auto;
    position: relative;
    top: auto;
    bottom: auto;
    left: auto;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .customization__panel {
    width: 92.4581%;
  }
}

.customization__later {
  top: 0;
  bottom: 0;
  left: var(--layout-margin);
  width: min(7 * (100% - 2 * var(--layout-margin) - 11 * var(--grid-gutter)) / 12 + 6 * var(--grid-gutter), max(20.6875rem, (100svh - 4.375rem) * 755 / 698));
  aspect-ratio: 755 / 698;
  visibility: hidden;
  margin: auto 0;
  position: absolute;
}

@media (width <= 1024px) and (height >= 608px), (width <= 640px) and (aspect-ratio <= 1) {
  .customization__later {
    --top: 26.375rem;
    --bottom: 2rem;
    top: var(--top);
    width: min(100% - 2 * var(--layout-margin), (100svh - var(--top) - var(--bottom)) * 755 / 698);
    margin: 0 auto;
    bottom: auto;
    left: 0;
    right: 0;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .customization__later {
    --top: 19.8125rem;
    --bottom: 1rem;
  }
}

.customization__picture {
  border-radius: var(--rounded);
  display: block;
  position: absolute;
}

.customization__canvas {
  position: absolute;
  overflow: hidden;
}

.customization__words {
  position: absolute;
  inset: 0;
}

.customization__type {
  width: 100%;
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--size);
  letter-spacing: -0.02em;
  text-align: center;
  white-space: nowrap;
  color: var(--on-fg);
  line-height: 1;
  position: absolute;
  bottom: 8%;
  left: 0;
}

.customization__type--dark {
  color: var(--fg);
}

.customization__timeline {
  border-radius: var(--rounded);
  visibility: hidden;
  position: absolute;
  overflow: hidden;
}

.customization__track {
  position: absolute;
}

.customization__clip {
  border: calc(var(--track) * 0.04) solid var(--logo);
  border-radius: calc(var(--track) * 0.16);
  background: var(--logo);
  visibility: hidden;
  display: flex;
  position: absolute;
  top: 0;
  bottom: 0;
  overflow: hidden;
}

.customization__frame {
  -o-object-fit: cover;
  object-fit: cover;
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
}

.customization__label {
  left: calc(var(--track) * 0.24);
  padding: calc(var(--track) * 0.05) calc(var(--track) * 0.16);
  font-weight: 500;
  font-size: calc(var(--track) * 0.3);
}

.customization__label,
.customization__length {
  border-radius: var(--radius-pill);
  background: var(--on-fg);
  color: var(--fg);
  font-family: var(--font-sans);
  white-space: nowrap;
  line-height: 1.1;
  position: absolute;
  top: 50%;
  translate: 0 -50%;
}

.customization__length {
  right: calc(var(--track) * 0.16);
  padding: calc(var(--track) * 0.04) calc(var(--track) * 0.12);
  font-weight: 600;
  font-size: calc(var(--track) * 0.22);
}

.customization__swatches {
  align-self: stretch;
  display: block;
  container-type: inline-size;
}

.customization__colours {
  --swatch: min(2.25rem, (100cqi - 3 * var(--swatch-gap) - var(--space-8)) / 4);
  --swatch-gap: 0.625rem;
  gap: var(--swatch-gap);
  display: flex;
  position: relative;
}

.customization__swatch {
  width: var(--swatch);
  height: var(--swatch);
  box-shadow: inset 0 0 0 var(--border-hairline) var(--hairline);
  cursor: pointer;
  background-color: #0000;
  background-size: cover;
  border: 0;
  border-radius: 50%;
  padding: 0;
}

.customization__ring {
  top: calc(var(--space-4) * -1);
  left: calc(var(--space-4) * -1);
  width: calc(var(--swatch) + var(--space-4) * 2);
  height: calc(var(--swatch) + var(--space-4) * 2);
  border: var(--space-2) solid var(--fg);
  border-radius: 50%;
  position: absolute;
}

.customization__steps {
  top: 50%;
  right: var(--layout-margin);
  left: calc(var(--layout-margin) + ((100% - 2 * var(--layout-margin) - 11 * var(--grid-gutter)) / 12 + var(--grid-gutter)) * 7);
  align-items: center;
  gap: 0.625rem;
  height: min(43.125rem, 100svh - 4.875rem);
  display: flex;
  position: absolute;
  transform: translateY(-50%);
}

@media (width <= 1024px) and (height >= 608px), (width <= 640px) and (aspect-ratio <= 1) {
  .customization__steps {
    flex: 1;
    height: auto;
    min-height: 0;
    margin-top: 1.5rem;
    position: relative;
    inset: auto;
    overflow: hidden;
    transform: none;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .customization__steps {
    margin-top: 0.75rem;
  }
}

.customization__ruler {
  flex: none;
  align-self: stretch;
  width: 1.25rem;
}

.customization__view {
  min-width: 0;
  height: min(33.9375rem, 100%);
  -webkit-mask-image: linear-gradient(transparent, #000 var(--fade-top, 0), #000 calc(100% - var(--fade-bottom, 0px)), transparent);
  mask-image: linear-gradient(transparent, #000 var(--fade-top, 0), #000 calc(100% - var(--fade-bottom, 0px)), transparent);
  flex: 1;
  overflow: hidden;
}

@media (width <= 1024px) and (height >= 608px), (width <= 640px) and (aspect-ratio <= 1) {
  .customization__view {
    align-self: stretch;
    height: auto;
  }
}

.customization__list {
  margin: 0;
  padding: 0;
  list-style: none;
  position: relative;
}

.customization__step {
  padding: var(--space-20);
  opacity: 0.7;
}

.customization__pick,
.customization__step {
  gap: var(--space-20);
  flex-direction: column;
  align-items: flex-start;
  display: flex;
}

.customization__pick {
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  background: 0 0;
  border: 0;
  align-self: stretch;
  padding: 0;
}

.customization__index {
  display: block;
}

.customization__number {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  padding: var(--space-4) var(--space-12);
  border: var(--border-hairline) solid var(--fg);
  border-radius: var(--radius-pill);
  display: block;
}

.customization__copy {
  gap: var(--space-12);
  flex-direction: column;
  width: 16rem;
  max-width: 100%;
  display: flex;
}

.customization__name {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h3);
  line-height: 1;
}

@media (width <= 1024px) {
  .customization__name {
    font-size: var(--font-size-tablet-h3);
  }
}

@media (width <= 640px) {
  .customization__name {
    font-size: var(--font-size-mobile-h3);
  }
}

.customization__text {
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  color: var(--fg-secondary);
}

.customization__more {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h2);
  line-height: 1;
  top: 0;
  bottom: 0;
  right: var(--layout-margin);
  left: calc(var(--layout-margin) + ((100% - 2 * var(--layout-margin) - 11 * var(--grid-gutter)) / 12 + var(--grid-gutter)) * 7);
  height: fit-content;
  color: var(--fg);
  flex-direction: column;
  margin: auto 0;
  display: flex;
  position: absolute;
}

@media (width <= 1024px) {
  .customization__more {
    font-size: var(--font-size-tablet-h2);
  }
}

@media (width <= 640px) {
  .customization__more {
    font-size: var(--font-size-mobile-h2);
  }
}

@media (width <= 1024px) and (height >= 608px), (width <= 640px) and (aspect-ratio <= 1) {
  .customization__more {
    top: 4rem;
    bottom: auto;
    left: var(--layout-margin);
    margin: 0;
  }
}

@media (width > 640px) and (width <= 1024px) and (height < 608px) {
  .customization__more {
    font-size: min(var(--font-size-tablet-h2), (100svh - 3rem) / 7.2);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .customization__more {
    top: 2.5rem;
  }
}

.customization__line {
  display: block;
}

.customization__arrow {
  display: inline-block;
}

.customization__line--in {
  margin-left: 2.1em;
}

.customization__line--right {
  text-align: right;
}

.customization__line--end {
  align-self: flex-end;
}
</style>
