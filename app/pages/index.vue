<script setup lang="ts">
import { hydrateOnVisible } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { springSettled, stepSpringSecondOrder } from '~/utils/spring'
import {
  BASE_SLOW_ZONES,
  CATEGORIES_TIMING,
  HANDOFF_LIMIT,
  HERO_STAGE,
  SECTION_LENGTHS,
  STORY_ANCHORS,
  TOTAL_STORY_UNITS,
  UNIT_HEIGHT_RATIO,
  categorySlotFromPick,
  currentStorySectionIndex,
  evaluateMainTimeline,
  extraSlowScrollUnits,
  mapScrollToUnits,
  storyStageMetrics,
  unitHeightPx,
  type SlowZone,
} from '~/utils/story/timeline'
import { yieldTurn } from '~/utils/yieldTurn'

usePageSeo({
  ...HOME_META,
  path: '/',
  schema: buildHomeSchema(),
})

const AsyncLibrary = defineAsyncComponent({ loader: () => import('~/components/Library.vue'), hydrate: hydrateOnVisible() })
const AsyncCategories = defineAsyncComponent({ loader: () => import('~/components/Categories.vue'), hydrate: hydrateOnVisible() })
const AsyncShortcut = defineAsyncComponent({ loader: () => import('~/components/Shortcut.vue'), hydrate: hydrateOnVisible() })
const AsyncCustomization = defineAsyncComponent({ loader: () => import('~/components/Customization.vue'), hydrate: hydrateOnVisible() })
const AsyncDistortion = defineAsyncComponent({ loader: () => import('~/components/Distortion.vue'), hydrate: hydrateOnVisible() })
const AsyncAgents = defineAsyncComponent({ loader: () => import('~/components/Agents.vue'), hydrate: hydrateOnVisible() })
const AsyncDevices = defineAsyncComponent({ loader: () => import('~/components/Devices.vue'), hydrate: hydrateOnVisible() })
const AsyncExport = defineAsyncComponent({ loader: () => import('~/components/Export.vue'), hydrate: hydrateOnVisible() })
const AsyncPricing = defineAsyncComponent({ loader: () => import('~/components/Pricing.vue'), hydrate: hydrateOnVisible() })
const AsyncStart = defineAsyncComponent({ loader: () => import('~/components/Start.vue'), hydrate: hydrateOnVisible() })
const AsyncAppFooter = defineAsyncComponent({ loader: () => import('~/components/AppFooter.vue'), hydrate: hydrateOnVisible() })

const SPRING_STIFFNESS = 18

const { gsap, ScrollTrigger } = ensureGsap()
const stage = ref<HTMLElement | null>(null)
const story = ref<HTMLElement | null>(null)
const room = ref<HTMLElement | null>(null)
const mark = ref<HTMLElement | null>(null)

const progress = useStoryProgress()
const categories = useStoryCategories()
const reduced = usePreferredReducedMotion()
const { reach } = useAnalytics()

const totalPinned = TOTAL_STORY_UNITS + extraSlowScrollUnits(BASE_SLOW_ZONES.map((z) => ({ ...z, px: 0 })), 1)

const clampLag = (delta: number) => {
  const { knee, most } = HANDOFF_LIMIT
  const abs = Math.abs(delta)
  return abs <= knee ? delta : Math.sign(delta) * (knee + (most - knee) * Math.tanh((abs - knee) / (most - knee)))
}

const scrollSpring = { raw: 0, shown: 0, pace: 0, ready: false }
let prevSectionIdx = -1

const syncSectionClasses = (units: number) => {
  const idx = currentStorySectionIndex(units)
  const stageEl = stage.value
  if (idx !== prevSectionIdx && stageEl) {
    prevSectionIdx = idx
    if (idx) {
      const anchor = STORY_ANCHORS[idx]!
      reach(anchor.name === 'agents' ? 'mcp' : anchor.name)
    }
    stageEl.classList.add('is-told')
    for (const [si, secEl] of Array.from(stageEl.querySelectorAll(':scope > section')).entries()) {
      secEl.classList.toggle('is-on', si === idx)
    }
  }
}

const applyTimelineUnits = (units: number) => {
  syncSectionClasses(units)
  const evalState = evaluateMainTimeline(units)
  progress.value = evalState.progress
  const clampedPick = Math.min(evalState.pick, 7)
  const activeSlot = categorySlotFromPick(clampedPick, categories.value.on)
  categories.value = {
    over: evalState.over,
    pick: clampedPick,
    on: activeSlot,
    slide: evalState.slide,
    heights: units,
  }
}

let tallPanners: Array<HTMLElement | null> = []
const prevPans: number[] = []

const applyScrollUnits = (rawUnits: number) => {
  const { heights, pans } = mapScrollToUnits(rawUnits, storyStageMetrics.tall, storyStageMetrics.unit)
  for (const [idx, panEl] of tallPanners.entries()) {
    if (!panEl) continue
    const y = Math.round(pans[idx]! * 10) / 10
    if (prevPans[idx] !== y) {
      prevPans[idx] = y
      panEl.style.transform = y ? `translateY(${-y}px)` : ''
    }
  }
  applyTimelineUnits(heights)
}

const feedScrollUnits = (rawUnits: number) => {
  scrollSpring.raw = rawUnits
  if (!scrollSpring.ready || reduced.value === 'reduce') {
    scrollSpring.ready = true
    scrollSpring.shown = rawUnits
    scrollSpring.pace = 0
    applyScrollUnits(rawUnits)
  }
}

const tickScrollSpring = (_time: number, dtMs: number) => {
  if (scrollSpring.shown === scrollSpring.raw && scrollSpring.pace === 0) return
  const next = stepSpringSecondOrder(
    { x: scrollSpring.shown, v: scrollSpring.pace },
    scrollSpring.raw,
    Math.min(0.1, dtMs / 1000),
    SPRING_STIFFNESS
  )
  if (springSettled(next, scrollSpring.raw)) {
    scrollSpring.shown = scrollSpring.raw
    scrollSpring.pace = 0
  } else {
    scrollSpring.shown = next.x
    scrollSpring.pace = next.v
  }
  applyScrollUnits(scrollSpring.raw - clampLag(scrollSpring.raw - scrollSpring.shown))
}

let gsapCtx: gsap.Context | null = null
let removeRefreshInit: (() => void) | null = null

onMounted(async () => {
  const stageEl = stage.value
  if (!stageEl) return
  const [maskStart, maskEnd] = HERO_STAGE.mask
  const [wallOutStart, wallOutEnd] = CATEGORIES_TIMING.library.map(
    (u) => HERO_STAGE.scroll + SECTION_LENGTHS.stays + u * SECTION_LENGTHS.over
  ) as [number, number]

  const measureZones = () => {
    const viewH = window.innerHeight
    const unitPx = (storyStageMetrics.unit = unitHeightPx(viewH))
    const sectionZones = Array.from(stageEl.querySelectorAll<HTMLElement>(':scope > section')).flatMap((sec, idx) => {
      const tall = sec.querySelector<HTMLElement>('[data-tall]')
      const extraPx = tall ? Math.round(tall.offsetHeight - sec.clientHeight) : 0
      const anchor = STORY_ANCHORS[idx]
      if (!tall || extraPx <= 0 || !anchor) return []
      return [
        {
          from: anchor.at,
          to: 'till' in anchor ? anchor.till! : anchor.at,
          px: extraPx,
          by: 1,
          back: 'back' in anchor ? anchor.back : undefined,
          screen: tall as HTMLElement | null,
        },
      ]
    })

    const combined = [
      ...sectionZones,
      ...BASE_SLOW_ZONES.map((z) => ({ ...z, px: 0, screen: null as HTMLElement | null })),
    ].sort((a, b) => a.from - b.from)

    for (const el of tallPanners) {
      if (el) el.style.transform = ''
    }
    tallPanners = combined.map((z) => z.screen)
    prevPans.length = 0

    const slowZones: SlowZone[] = combined.map(({ screen: _, ...zone }) => zone)
    storyStageMetrics.tall = slowZones

    if (room.value) {
      room.value.style.height = `${(TOTAL_STORY_UNITS + extraSlowScrollUnits(slowZones, unitPx)) * unitPx}px`
    }
    stageEl.style.height = `${viewH}px`
    if (mark.value) {
      mark.value.style.top = `${HERO_STAGE.scroll * unitPx}px`
    }

    const contactEl = story.value?.querySelector<HTMLElement>('#contact')
    const storyBounds = story.value?.getBoundingClientRect()
    storyStageMetrics.end =
      contactEl && storyBounds
        ? {
            from: storyBounds.top + window.scrollY,
            top: contactEl.getBoundingClientRect().top - storyBounds.top,
            height: contactEl.getBoundingClientRect().height,
            release: storyBounds.height - viewH,
          }
        : null
  }

  measureZones()
  ScrollTrigger.addEventListener('refreshInit', measureZones)
  removeRefreshInit = () => ScrollTrigger.removeEventListener('refreshInit', measureZones)
  await yieldTurn()
  if (!stage.value) return

  gsapCtx = gsap.context(() => {
    ScrollTrigger.create({
      trigger: story.value,
      start: 'top top',
      end: 'max',
      onUpdate: (self) => feedScrollUnits(Math.max(0, self.scroll()) / storyStageMetrics.unit),
      onRefresh: (self) => feedScrollUnits(Math.max(0, self.scroll()) / storyStageMetrics.unit),
    })

    gsap
      .timeline({
        scrollTrigger: {
          trigger: story.value,
          start: 'top top',
          end: () => `+=${TOTAL_STORY_UNITS * storyStageMetrics.unit}`,
          scrub: true,
        },
      })
      .fromTo(
        '.library__wall',
        { opacity: 0 },
        { opacity: 1, duration: (maskEnd! - maskStart!) * HERO_STAGE.scroll, ease: 'power2.inOut' },
        maskStart! * HERO_STAGE.scroll
      )
      .to(
        '.library__wall',
        { opacity: 0, duration: wallOutEnd - wallOutStart, ease: 'power2.inOut' },
        wallOutStart
      )
      .set({}, {}, TOTAL_STORY_UNITS)
  }, stageEl)

  gsap.ticker.add(tickScrollSpring)
})

onBeforeUnmount(() => {
  removeRefreshInit?.()
  gsap.ticker.remove(tickScrollSpring)
  gsapCtx?.revert()
})
</script>

<template>
  <main class="home">
    <div
      ref="story"
      class="story"
      :style="{
        '--pinned': totalPinned * UNIT_HEIGHT_RATIO,
        '--library': HERO_STAGE.scroll * UNIT_HEIGHT_RATIO,
      }"
    >
      <span id="library" ref="mark" class="story__mark" />
      <div ref="stage" class="story__stage">
        <StoryScene />
        <Hero />
        <AsyncLibrary />
        <AsyncCategories />
        <AsyncShortcut />
        <AsyncCustomization />
        <AsyncDistortion />
        <AsyncAgents />
        <AsyncDevices />
        <AsyncExport />
      </div>
      <div ref="room" class="story__room" />
      <AsyncPricing />
      <AsyncStart />
    </div>
    <AsyncAppFooter hint />
    <AppHandoff />
  </main>
</template>

<style scoped>
.home {
  overflow-x: clip;
}

.story {
  position: relative;
}

.story__mark {
  top: calc(var(--library) * 100svh);
  position: absolute;
  left: 0;
}

.story__room {
  height: calc(var(--pinned) * 100svh);
}

.story__stage {
  background: var(--bg);
  width: 100%;
  display: grid;
  position: sticky;
  top: 0;
  transform: translate(0);
}

.story__stage > * {
  grid-area: 1 / 1;
}

.story__stage > :nth-child(n + 3) {
  visibility: hidden;
}

.story__stage.is-told > section {
  pointer-events: none;
}

.story__stage.is-told > section.is-on {
  pointer-events: auto;
}
</style>
