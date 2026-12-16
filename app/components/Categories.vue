<script setup lang="ts">
import { usePreferredReducedMotion, useResizeObserver } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { applyKerningCompensation, measureCharPositions } from '~/utils/kerning'
import { RULER_CONFIG, thumbMiddle } from '~/utils/rulerCanvas'
import {
  CATEGORIES_TIMING,
  HERO_STAGE,
  SECTION_LENGTHS,
  SHORTCUT_TIMING,
  linearBand,
  mapUnitsToScroll,
  shortcutProgress,
  smoothScrollToY,
  storyStageMetrics,
  unitHeightPx,
} from '~/utils/story/timeline'

const CATEGORY_NAMES = ['Orbits', 'Halos', 'Matrices', 'Drums', 'Planes', 'Cascades', 'Ribbons'] as const

const SPRING_STIFFNESS = 9
const ARROW_STAGGER = 0.2
const MASK_FADE_PX = 80

const opacityForDist = (d: number) => (d <= 1 ? 1 - 0.4 * d : Math.max(0.1, 0.7 - 0.1 * d))
const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

const STILL_CARD_LAYOUTS = {
  d: {
    field: [762, 684.5],
    cards: [
      [295, 4.5, 110],
      [465, 36.5, 170],
      [672, 0, 90],
      [292, 212, 150],
      [607, 278, 120],
      [0, 443.5, 130],
      [247, 521.5, 100],
      [427, 471.5, 160],
      [662, 550, 90],
    ],
  },
  t: {
    field: [362, 624],
    cards: [
      [134, 5, 68],
      [212, 37, 105],
      [306, 0, 56],
      [133, 212, 93],
      [276, 278, 74],
      [0, 444, 81],
      [112, 522, 62],
      [194, 472, 99],
      [301, 550, 56],
    ],
  },
  p: {
    field: [358, 259],
    cards: [
      [134, 2, 56],
      [210, 16, 88],
      [314, 0, 44],
      [124, 90, 76],
      [302, 102, 56],
      [0, 152, 66],
      [94, 192, 50],
      [210, 150, 82],
      [310, 196, 44],
    ],
  },
} as const

const bpEntries = Object.entries(STILL_CARD_LAYOUTS) as Array<
  [keyof typeof STILL_CARD_LAYOUTS, (typeof STILL_CARD_LAYOUTS)['d']]
>

const fieldVars = Object.fromEntries(
  bpEntries.flatMap(([bp, cfg]) => [
    [`--${bp}-height`, cfg.field[1]],
    [`--${bp}-ratio`, cfg.field[0] / cfg.field[1]],
  ])
)

const stillCards = STILL_CARD_LAYOUTS.d.cards.map((_, idx) =>
  Object.fromEntries(
    bpEntries.flatMap(([bp, cfg]) => {
      const [fw, fh] = cfg.field
      const [cx, cy, cw] = cfg.cards[idx]!
      return [
        [`--${bp}-x`, `${(cx / fw) * 100}%`],
        [`--${bp}-y`, `${(cy / fh) * 100}%`],
        [`--${bp}-w`, `${(cw / fw) * 100}%`],
      ]
    })
  )
)

const { gsap } = ensureGsap()
const fallback = useStoryFallback()
const categories = useStoryCategories()
const reduced = usePreferredReducedMotion()
const { track } = useAnalytics()

const root = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const rows = ref<HTMLElement | null>(null)
const arrow = ref<HTMLElement | null>(null)

const visibleAmount = computed(() =>
  Math.min(
    linearBand(categories.value.over, CATEGORIES_TIMING.words),
    1 - linearBand(shortcutProgress(categories.value.heights ?? 0), SHORTCUT_TIMING.categories)
  )
)

useReveal(root, () => visibleAmount.value)

const metrics = reactive({
  tops: [] as number[],
  heights: [] as number[],
  room: 0,
  block: 0,
  ruler: 0,
  rulerHeight: 0,
  list: 0,
  listHeight: 0,
  shows: 0,
  height: 0,
  unit: 1,
  drum: false,
})

let lastMaskKey = ''
const syncMask = (listEl: HTMLElement, listOffset: number, rowsShift: number) => {
  const fade = MASK_FADE_PX * metrics.unit
  const [topY, bottomY] = metrics.drum ? [0, metrics.listHeight] : [listOffset - metrics.list, metrics.height - metrics.list + listOffset]
  const edgeFade = (y: number) => {
    for (const [idx, top] of metrics.tops.entries()) {
      const start = metrics.block + rowsShift + top
      const end = start + metrics.heights[idx]!
      if (start < y && y < end) return Math.min(y - start, end - y)
    }
    return 0
  }
  const fades = [topY, bottomY].map((y) => Math.min(fade, edgeFade(y)))
  const key = [topY, bottomY, ...fades].map((v) => v.toFixed(1)).join(' ')
  if (key === lastMaskKey) return
  lastMaskKey = key
  listEl.style.setProperty('--mask-top', `${topY.toFixed(1)}px`)
  listEl.style.setProperty('--mask-bottom', `${bottomY.toFixed(1)}px`)
  listEl.style.setProperty('--fade-top', `${fades[0]!.toFixed(1)}px`)
  listEl.style.setProperty('--fade-bottom', `${fades[1]!.toFixed(1)}px`)
}

const topAtSlot = (slot: number) => {
  const i = Math.max(0, Math.min(metrics.tops.length - 1, Math.floor(slot)))
  const next = Math.min(metrics.tops.length - 1, i + 1)
  return metrics.tops[i]! + (metrics.tops[next]! - metrics.tops[i]!) * (slot - i)
}

const centerAtSlot = (slot: number) => topAtSlot(slot) + (metrics.heights[0] ?? 0) / 2

const placeSpring = { place: categories.value.on, pace: 0 }
const activeIndex = computed(() => categories.value.on)

let letterCache: HTMLElement[][] = []
let kernedOnce = false
const resolveLetters = (rowsEl: HTMLElement) => {
  if (!letterCache.length || letterCache.some((arr) => arr.some((el) => !el.isConnected))) {
    letterCache = Array.from(rowsEl.querySelectorAll('.categories__item')).map((item) =>
      Array.from(item.querySelectorAll<HTMLElement>('.categories__letter'))
    )
    kernedOnce = false
  }
  if (!kernedOnce && document.fonts?.status === 'loaded') {
    kernedOnce = true
    for (const letters of letterCache) {
      const sr = letters[0]?.closest('.categories__item')?.querySelector('.sr-only')
      if (!sr || letters[0]?.dataset.kerned) continue
      const probe = document.createElement('span')
      probe.textContent = sr.textContent
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'
      letters[0]!.parentElement!.append(probe)
      applyKerningCompensation(letters, measureCharPositions(probe))
      probe.remove()
      for (const el of letters) el.dataset.kerned = '1'
    }
  }
  return letterCache
}

const pickCategory = (idx: number) => {
  track('pick_category', { category: CATEGORY_NAMES[idx] })
  const unit = storyStageMetrics.unit || unitHeightPx(window.innerHeight)
  const targetUnits = HERO_STAGE.scroll + SECTION_LENGTHS.stays + SECTION_LENGTHS.over + (idx + 0.5) * SECTION_LENGTHS.each
  smoothScrollToY(Math.round(mapUnitsToScroll(targetUnits, storyStageMetrics.tall, unit) * unit))
}

const lastOpacity: string[] = []
const lastShift: string[][] = []

const renderList = () => {
  const listEl = list.value
  const rowsEl = rows.value
  if (!listEl || !rowsEl || !metrics.tops.length) return
  const pos = placeSpring.place
  const allLetters = resolveLetters(rowsEl)

  for (const [idx, item] of Array.from(rowsEl.querySelectorAll<HTMLElement>('.categories__item')).entries()) {
    const dist = Math.abs(idx - pos)
    const op = opacityForDist(dist).toFixed(3)
    if (lastOpacity[idx] !== op) {
      lastOpacity[idx] = op
      item.style.opacity = op
    }
    const focus = Math.max(0, 1 - dist)
    const rowLetters = allLetters[idx] ?? []
    const denom = Math.max(1, rowLetters.length - 1)
    const cache = lastShift[idx] ?? (lastShift[idx] = [])
    for (const [li, letter] of rowLetters.entries()) {
      const x = metrics.room * smoothstep(focus * 1.2 - (ARROW_STAGGER * (rowLetters.length - 1 - li)) / denom)
      const val = x ? `translateX(${x.toFixed(2)}px)` : ''
      if (cache[li] !== val) {
        cache[li] = val
        letter.style.transform = val
      }
    }
  }

  if (arrow.value) {
    arrow.value.style.transform = `translateY(${topAtSlot(pos)}px)`
  }

  if (metrics.drum) {
    const shift = metrics.listHeight / 2 - metrics.block - centerAtSlot(pos)
    rowsEl.style.transform = `translateY(${shift}px)`
    listEl.style.transform = ''
    syncMask(listEl, 0, shift)
  } else {
    const nextItemTop = metrics.list + metrics.block + topAtSlot(Math.min(pos + 1, metrics.tops.length - 1))
    const lastEnd = metrics.list + metrics.block + topAtSlot(metrics.tops.length - 1) + (metrics.heights[0] ?? 0)
    const need = nextItemTop + (metrics.heights[0] ?? 0) - metrics.shows
    const scrollOff = Math.max(0, Math.min(need, lastEnd - metrics.shows))
    listEl.style.transform = scrollOff > 0 ? `translateY(${-scrollOff}px)` : ''
    rowsEl.style.transform = ''
    syncMask(listEl, scrollOff, 0)
  }
}

useResizeObserver(root, () => {
  const rootEl = root.value
  const listEl = list.value
  const rowsEl = rows.value
  const rulerEl = rootEl?.querySelector<HTMLElement>('.categories__ruler')
  if (!rootEl || !listEl || !rowsEl || !rulerEl) return
  const items = Array.from(rowsEl.querySelectorAll<HTMLElement>('.categories__item'))
  metrics.tops = items.map((el) => el.offsetTop)
  metrics.heights = items.map((el) => el.offsetHeight)
  const cs = getComputedStyle(rootEl)
  metrics.drum = cs.getPropertyValue('--drum').trim() === '1'
  metrics.room = arrow.value?.offsetWidth ?? 0
  metrics.block = rowsEl.offsetTop
  metrics.ruler = rulerEl.offsetTop
  metrics.rulerHeight = rulerEl.offsetHeight
  let accTop = 0
  for (let node: HTMLElement | null = listEl; node && node !== rootEl; node = node.offsetParent as HTMLElement | null) {
    accTop += node.offsetTop
  }
  metrics.list = accTop
  metrics.listHeight = listEl.offsetHeight
  metrics.shows = rootEl.clientHeight - Number.parseFloat(cs.paddingBottom)
  metrics.height = rootEl.clientHeight
  metrics.unit = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
  renderList()
})

const stepPlace = (_time: number, dtMs: number) => {
  const target = categories.value.on
  if (placeSpring.place === target && placeSpring.pace === 0) return
  if (reduced.value === 'reduce') {
    placeSpring.place = target
    placeSpring.pace = 0
  } else {
    const dt = Math.min(0.1, dtMs / 1000)
    const err = placeSpring.place - target
    const slope = placeSpring.pace + SPRING_STIFFNESS * err
    const decay = Math.exp(-9 * dt)
    placeSpring.place = target + (err + slope * dt) * decay
    placeSpring.pace = (placeSpring.pace - SPRING_STIFFNESS * slope * dt) * decay
    if (Math.abs(placeSpring.place - target) < 1e-4 && Math.abs(placeSpring.pace) < 0.001) {
      placeSpring.place = target
      placeSpring.pace = 0
    }
  }
  renderList()
}

onMounted(() => gsap.ticker.add(stepPlace))
onBeforeUnmount(() => gsap.ticker.remove(stepPlace))

const rulerMiddle = computed(() => {
  if (!metrics.tops.length) return null
  const clamped = Math.max(0, Math.min(CATEGORY_NAMES.length - 1, categories.value.pick - 0.5))
  if (metrics.drum) {
    return thumbMiddle(clamped / (CATEGORY_NAMES.length - 1), metrics.rulerHeight, RULER_CONFIG.least * metrics.unit)
  }
  return metrics.block + centerAtSlot(clamped) - metrics.ruler
})
</script>

<template>
  <section ref="root" class="categories" aria-labelledby="categories-title">
    <h2 id="categories-title" class="sr-only">Spatial rigs</h2>
    <div class="container categories__body">
      <div class="categories__cards" :style="fieldVars" aria-hidden="true">
        <div class="categories__field" data-story="categories" />
        <div v-if="fallback" class="categories__still" :style="{ opacity: visibleAmount }">
          <img
            v-for="(cardStyle, idx) in stillCards"
            :key="idx"
            class="categories__card"
            :style="cardStyle"
            :src="`/pictures/${idx + 1}.webp`"
            width="720"
            height="1053"
            alt=""
            loading="lazy"
            decoding="async"
          >
        </div>
      </div>

      <div ref="list" class="categories__list">
        <AppRuler class="categories__ruler" :middle="rulerMiddle" :grown="visibleAmount" />
        <div ref="rows" class="categories__rows">
          <span ref="arrow" class="categories__arrow" data-reveal="block" aria-hidden="true">
            <span>→</span>
          </span>
          <ul class="categories__items">
            <li
              v-for="(name, idx) in CATEGORY_NAMES"
              :key="name"
              class="categories__item"
              :aria-current="idx === activeIndex || undefined"
            >
              <button type="button" class="categories__pick" @click="pickCategory(idx)">
                <span class="sr-only">{{ name }}</span>
                <span class="categories__name" data-reveal="text" aria-hidden="true">
                  <span v-for="(ch, ci) in name" :key="ci" class="categories__letter">{{ ch }}</span>
                </span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.categories {
  --drum: 0;
  align-items: safe center;
  height: 100svh;
  padding: 2rem 0 1.25rem;
  display: flex;
  position: relative;
  overflow: hidden;
}

@media (width <= 1024px) {
  .categories {
    padding: var(--space-64) 0;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories {
    --drum: 1;
    --top: 1.125rem;
    padding: var(--top) 0 1.5rem;
    flex-direction: column;
    align-items: stretch;
  }
}

.categories__body {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: clamp(var(--font-size-tablet-h1), (100svh - 3.25rem) / 6.9, var(--font-size-h1));
  line-height: var(--leading-h1);
  position: static;
}

@media (width <= 1024px) {
  .categories__body {
    font-size: clamp(var(--font-size-mobile-h1), (100svh - 8rem) / 8.7, var(--font-size-tablet-h1));
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__body {
    --room: max(7.5rem, 100svh - 25.3125rem);
    font-size: var(--font-size-mobile-h1);
    flex-direction: column;
    flex: 1;
    display: flex;
    position: relative;
  }
}

.categories__cards {
  top: 0;
  bottom: 0;
  right: 0;
  left: calc(var(--layout-margin) + ((100% - 2 * var(--layout-margin) - 11 * var(--grid-gutter)) / 12 + var(--grid-gutter)) * 7);
  pointer-events: none;
  position: absolute;
}

@media (width <= 1024px) {
  .categories__cards {
    left: calc(50% + 1.4375rem);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__cards {
    min-height: var(--room);
    flex: 1;
    display: flex;
    position: relative;
    inset: auto;
  }
}

.categories__field {
  position: absolute;
  inset: 0;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__field {
    inset: calc(var(--top) * -1) calc(var(--layout-margin) * -1) 0;
  }
}

.categories__still {
  height: min(var(--d-height) * 0.0625rem, 100svh - 5.21875rem);
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  transform: translateY(-50%);
}

@media (width <= 1024px) {
  .categories__still {
    height: min(var(--t-height) * 0.0625rem, 100svh - 8rem);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__still {
    width: min(100%, var(--room) * var(--p-ratio));
    height: auto;
    aspect-ratio: var(--p-ratio);
    margin: auto;
    position: relative;
    top: auto;
    transform: none;
  }
}

.categories__card {
  top: var(--d-y);
  left: var(--d-x);
  width: var(--d-w);
  aspect-ratio: 3 / 4;
  -o-object-fit: cover;
  object-fit: cover;
  border-radius: var(--radius-card);
  height: auto;
  box-shadow: var(--shadow-card-glow);
  position: absolute;
}

@media (width <= 1024px) {
  .categories__card {
    top: var(--t-y);
    left: var(--t-x);
    width: var(--t-w);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__card {
    top: var(--p-y);
    left: var(--p-x);
    width: var(--p-w);
  }
}

.categories__list {
  gap: var(--space-10);
  -webkit-mask-image: linear-gradient(
    transparent var(--mask-top, -1px),
    #000 calc(var(--mask-top, -1px) + var(--fade-top, 0px)),
    #000 calc(var(--mask-bottom, 100%) - var(--fade-bottom, 0px)),
    transparent var(--mask-bottom, 100%)
  );
  mask-image: linear-gradient(
    transparent var(--mask-top, -1px),
    #000 calc(var(--mask-top, -1px) + var(--fade-top, 0px)),
    #000 calc(var(--mask-bottom, 100%) - var(--fade-bottom, 0px)),
    transparent var(--mask-bottom, 100%)
  );
  display: flex;
  position: relative;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__list {
    flex: none;
    height: 21.875rem;
    margin-top: 0.8125rem;
    overflow: hidden;
  }
  .categories__ruler {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
  }
}

.categories__rows {
  position: relative;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__rows {
    margin-left: 1.875rem;
  }
}

.categories__items {
  flex-direction: column;
  gap: 0.1em;
  display: flex;
}

@media (width <= 1024px) {
  .categories__items {
    gap: 0.4em;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__items {
    gap: var(--space-20);
  }
}

.categories__item {
  white-space: nowrap;
}

.categories__name {
  display: block;
}

.categories__name :deep(.reveal-line-mask) {
  clip-path: inset(0 -100vw -0.2em -0.15em);
}

.categories__pick {
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-align: left;
  cursor: pointer;
  background: 0 0;
  border: 0;
  padding: 0;
  display: block;
}

.categories__letter {
  display: inline-block;
}

.categories__arrow {
  padding-right: 0.2em;
  position: absolute;
  top: 0;
  left: 0;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .categories__arrow {
    padding-right: var(--space-12);
  }
}

.categories__arrow > span {
  display: block;
}
</style>
