import type Lenis from 'lenis'
import { clamp, smoothstep } from './math'

export const HANDOFF_LIMIT = {
  knee: 0.08,
  most: 0.16,
}

export const HERO_STAGE = {
  scroll: 3,
  freeze: [0, 0.04] as [number, number],
  lens: [0, 0.2] as [number, number],
  carousel: [0.04, 0.34] as [number, number],
  land: [0.42, 0.94] as [number, number],
  fly: 0.16,
  mask: [0.7, 0.97] as [number, number],
}

export const HERO_TIMING = {
  hero: [0.03, 0.17] as [number, number],
  library: [HERO_STAGE.mask[0] + 0.1, HERO_STAGE.mask[1]] as [number, number],
}

export const SECTION_LENGTHS = {
  stays: 1.32,
  over: 2,
  each: 0.5,
  back: 0.1,
  shortcut: 1.95,
  custom: 1,
  step: 0.5,
  wall: 1.5,
  distort: 3,
  agents: 5.5,
  devices: 2.99,
  export: 2.2,
  last: 0.44,
  handover: 0.1 + HANDOFF_LIMIT.most,
}

export const UNIT_HEIGHT_RATIO = 1.4
export const unitHeightPx = (viewportHeight: number) => UNIT_HEIGHT_RATIO * viewportHeight

export const AT_SHORTCUT =
  HERO_STAGE.scroll + SECTION_LENGTHS.stays + SECTION_LENGTHS.over + 7 * SECTION_LENGTHS.each
export const AT_CUSTOMIZATION = AT_SHORTCUT + SECTION_LENGTHS.shortcut
export const AT_DISTORTION = AT_CUSTOMIZATION + SECTION_LENGTHS.custom + 4 * SECTION_LENGTHS.step + SECTION_LENGTHS.wall
export const AT_AGENTS = AT_DISTORTION + SECTION_LENGTHS.distort
export const AT_DEVICES = AT_AGENTS + SECTION_LENGTHS.agents
export const AT_EXPORT = AT_DEVICES + SECTION_LENGTHS.devices
export const TOTAL_STORY_UNITS =
  AT_EXPORT + SECTION_LENGTHS.export + SECTION_LENGTHS.last + SECTION_LENGTHS.handover

export const SHORTCUT_TIMING = {
  categories: [0, 0.25] as [number, number],
  title: [0.15, 0.45] as [number, number],
}

export const CATEGORIES_TIMING = {
  library: [-0.1125, 0.1375] as [number, number],
  words: [0.75, 1] as [number, number],
}

export const CATEGORIES_HOVER_SLIDE = 0.025
export const CATEGORY_HOVER_ZOOM = (idx: number) =>
  1 + (idx * SECTION_LENGTHS.each) / SECTION_LENGTHS.over

export const HERO_IDLE_SPEC = {
  pace: 1,
  steps: 200,
  fade: 0.15,
}

export const HERO_LAND_RANGE: [number, number] = [
  HERO_STAGE.land[1] * HERO_STAGE.scroll,
  HERO_STAGE.scroll + SECTION_LENGTHS.stays + 0.05 * SECTION_LENGTHS.over,
]

const CAROUSEL_RAMP = 0.15
const CAROUSEL_SPAN =
  HERO_STAGE.scroll * (1 - HERO_STAGE.land[1]) + 0.4 + 0.05 * SECTION_LENGTHS.over
const CAROUSEL_KNEE = 0.15

function carouselReverseRamp(dt: number): number {
  const total = HERO_LAND_RANGE[1] - HERO_LAND_RANGE[0]
  const d = clamp(dt, 0, total)
  if (total <= CAROUSEL_SPAN) return 1 - d / total
  if (d <= CAROUSEL_KNEE) return 1 - d / CAROUSEL_SPAN
  const power = (total - CAROUSEL_KNEE) / (CAROUSEL_SPAN - CAROUSEL_KNEE)
  const u = (d - CAROUSEL_KNEE) / (total - CAROUSEL_KNEE)
  return u >= 1 ? 0 : 1 - (CAROUSEL_KNEE + (CAROUSEL_SPAN - CAROUSEL_KNEE) * (1 - (1 - u) ** power)) / CAROUSEL_SPAN
}

function carouselSmoothRamp(u: number): number {
  const k = CAROUSEL_RAMP
  const t = clamp(u, 0, 1)
  const poly = (v: number) => k * (v ** 3 - v ** 4 / 2)
  const val =
    poly(Math.min(t, k) / k) +
    Math.max(0, Math.min(t, 0.85) - k) +
    (t > 0.85 ? k / 2 - poly((1 - t) / k) : 0)
  return t >= 1 ? 1 : val / 0.85
}

export function evaluateMainTimeline(units: number) {
  const afterHero = Math.max(0, units - HERO_STAGE.scroll)
  return {
    progress: clamp(units / HERO_STAGE.scroll, 0, 1),
    slide: carouselSmoothRamp(carouselReverseRamp(HERO_LAND_RANGE[1] - units)),
    over: clamp((afterHero - SECTION_LENGTHS.stays) / SECTION_LENGTHS.over, 0, 1),
    pick: (afterHero - SECTION_LENGTHS.stays - SECTION_LENGTHS.over) / SECTION_LENGTHS.each,
  }
}

export function categorySlotFromPick(pick: number, current: number): number {
  let idx = clamp(current, 0, 6)
  while (idx < 6 && pick >= idx + 1) idx++
  while (idx > 0 && pick < idx - SECTION_LENGTHS.back) idx--
  return idx
}

export function stepSlotFromStep(step: number, current: number): number {
  let idx = clamp(current, 0, 3)
  while (idx < 3 && step >= idx + 1) idx++
  while (idx > 0 && step < idx - SECTION_LENGTHS.back) idx--
  return idx
}

export const linearBand = (v: number, [a, b]: readonly [number, number]) => clamp((v - a) / (b - a), 0, 1)
export const cubicBand = (v: number, [a, b]: readonly [number, number]) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}
export const heroMotionDecay = (p: number) =>
  1 - smoothstep(HERO_STAGE.freeze[0], HERO_STAGE.freeze[1], p)

export const shortcutProgress = (u: number) => clamp((u - AT_SHORTCUT) / SECTION_LENGTHS.shortcut, 0, 1)
export const customizationProgress = (u: number) => ({
  comes: clamp((u - AT_CUSTOMIZATION) / SECTION_LENGTHS.custom, 0, 1),
  step: (u - AT_CUSTOMIZATION - SECTION_LENGTHS.custom) / SECTION_LENGTHS.step,
})
export const distortionProgress = (u: number) => clamp((u - AT_DISTORTION) / SECTION_LENGTHS.distort, 0, 1)
export const agentsProgress = (u: number) => clamp((u - AT_AGENTS) / SECTION_LENGTHS.agents, 0, 1)
export const devicesProgress = (u: number) => clamp((u - AT_DEVICES) / SECTION_LENGTHS.devices, 0, 1)
export const exportProgress = (u: number) => Math.max(0, (u - AT_EXPORT) / SECTION_LENGTHS.export)

export interface SlowZone {
  from: number
  to: number
  by?: number
  px?: number
  back?: number
}

const zoneDuration = (z: SlowZone, unitPx: number) =>
  Math.max(
    (z.to - z.from) * (z.by ?? 1),
    z.back === undefined ? (z.px ?? 0) / unitPx : (2 * (z.px ?? 0)) / unitPx + z.back
  )

const zonePan = (z: SlowZone, local: number, len: number, unitPx: number) =>
  z.back === undefined
    ? (local / len) * (z.px ?? 0)
    : Math.max(0, Math.min(z.px ?? 0, local * unitPx, (len - local) * unitPx))

export function mapScrollToUnits(scrollUnits: number, zones: SlowZone[], unitPx: number) {
  const pans = zones.map(() => 0)
  let offset = 0
  for (const [idx, z] of zones.entries()) {
    const start = z.from + offset
    if (scrollUnits <= start) break
    const len = zoneDuration(z, unitPx)
    if (scrollUnits < start + len) {
      const ratio = (scrollUnits - start) / len
      pans[idx] = zonePan(z, scrollUnits - start, len, unitPx)
      return {
        heights: z.from + ratio * (z.to - z.from),
        pans,
      }
    }
    pans[idx] = z.back === undefined ? (z.px ?? 0) : 0
    offset += len - (z.to - z.from)
  }
  return {
    heights: scrollUnits - offset,
    pans,
  }
}

export function mapUnitsToScroll(units: number, zones: SlowZone[], unitPx: number): number {
  let offset = 0
  for (const z of zones) {
    if (units <= z.from) break
    const len = zoneDuration(z, unitPx)
    if (units < z.to) {
      return z.from + offset + ((units - z.from) / (z.to - z.from)) * len
    }
    offset += len - (z.to - z.from)
  }
  return units + offset
}

export function extraSlowScrollUnits(zones: SlowZone[], unitPx: number): number {
  return zones.reduce((sum, z) => sum + zoneDuration(z, unitPx) - (z.to - z.from), 0)
}

export const STORY_ANCHORS = [
  { name: 'hero', from: 0, at: 0 },
  {
    name: 'library',
    from: HERO_STAGE.scroll * HERO_TIMING.library[0],
    at: HERO_STAGE.scroll,
    till: HERO_STAGE.scroll + SECTION_LENGTHS.stays,
    back: 0,
  },
  {
    name: 'categories',
    from: HERO_STAGE.scroll + SECTION_LENGTHS.stays + SECTION_LENGTHS.over * CATEGORIES_TIMING.words[0],
    at: HERO_STAGE.scroll + SECTION_LENGTHS.stays + SECTION_LENGTHS.over,
  },
  {
    name: 'shortcut',
    from: AT_SHORTCUT + SECTION_LENGTHS.shortcut * SHORTCUT_TIMING.title[0],
    at: AT_SHORTCUT + SECTION_LENGTHS.shortcut / 2,
  },
  {
    name: 'customization',
    from: AT_CUSTOMIZATION,
    at: AT_CUSTOMIZATION + SECTION_LENGTHS.custom,
  },
  {
    name: 'distortion',
    from: AT_DISTORTION,
    at: AT_DISTORTION + SECTION_LENGTHS.distort * 0.32,
  },
  {
    name: 'agents',
    from: AT_AGENTS,
    at: AT_AGENTS + SECTION_LENGTHS.agents * 0.26,
    till: AT_AGENTS + SECTION_LENGTHS.agents * 0.29,
  },
  {
    name: 'devices',
    from: AT_DEVICES + SECTION_LENGTHS.devices * (0.24 * (3 / SECTION_LENGTHS.devices)),
    at: AT_DEVICES + SECTION_LENGTHS.devices * (0.57 * (3 / SECTION_LENGTHS.devices)),
  },
  {
    name: 'export',
    from: AT_EXPORT + SECTION_LENGTHS.export * 0.1,
    at: AT_EXPORT + SECTION_LENGTHS.export * 0.275,
    till: AT_EXPORT + SECTION_LENGTHS.export * 0.865,
  },
]

const stepAt = (stepIdx: number) => AT_CUSTOMIZATION + SECTION_LENGTHS.custom + stepIdx * SECTION_LENGTHS.step

export const BASE_SLOW_ZONES: SlowZone[] = [
  { from: HERO_STAGE.scroll + SECTION_LENGTHS.stays + SECTION_LENGTHS.over, to: AT_SHORTCUT, by: 1.8 },
  { from: stepAt(0), to: stepAt(2), by: 1.4 },
  { from: stepAt(2), to: stepAt(4), by: 2.8 },
  { from: stepAt(4), to: AT_DISTORTION, by: 1.4 },
  { from: AT_AGENTS + SECTION_LENGTHS.agents * 0.24, to: AT_AGENTS + SECTION_LENGTHS.agents * 0.26, by: 4 },
]

export const storyLenisState: { lenis: Lenis | null; still: boolean } = {
  lenis: null,
  still: false,
}

export const storyStageMetrics: {
  unit: number
  tall: SlowZone[]
  end: { from: number; top: number; height: number; release: number } | null
} = {
  unit: 0,
  tall: [],
  end: null,
}

export const storyScrollBounds = {
  from: Infinity,
  covers: Infinity,
}

export const clampRulerScrollLimit = (limit: number) => Math.min(limit, storyScrollBounds.from)

export const currentStorySectionIndex = (units: number) =>
  Math.max(0, STORY_ANCHORS.findLastIndex((a) => units >= a.from))

const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)

export function smoothScrollToY(y: number, onDone?: () => void): boolean {
  const { lenis, still } = storyLenisState
  if (!lenis) return false
  const viewports = Math.abs(y - window.scrollY) / window.innerHeight
  lenis.scrollTo(y, {
    duration: Math.min(2.4, 0.8 + 0.05 * viewports),
    easing: easeInOutCubic,
    immediate: still,
    onComplete: onDone,
  })
  return true
}

export function jumpScrollToY(y: number) {
  const { lenis } = storyLenisState
  if (!lenis) {
    window.scrollTo({ top: y, behavior: 'instant' })
    return
  }
  const wasStopped = lenis.isStopped
  lenis.stop()
  lenis.resize()
  lenis.scrollTo(y, { immediate: true, force: true })
  if (!wasStopped) lenis.start()
}

export function resolveHashTargetY(selector: string): number | null {
  try {
    const el = document.querySelector(selector)
    if (!el) return null
    const stage = el.closest('.story__stage')
    const idx = stage ? [...stage.querySelectorAll(':scope > section')].indexOf(el) : -1
    const unitPx = storyStageMetrics.unit || unitHeightPx(window.innerHeight)
    if (idx >= 0 && STORY_ANCHORS[idx]) {
      return Math.floor(mapUnitsToScroll(STORY_ANCHORS[idx]!.at, storyStageMetrics.tall, unitPx) * unitPx)
    }
    return el.getBoundingClientRect().top + window.scrollY
  } catch {
    return null
  }
}

export function focusHashSection(selector: string) {
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(selector)
    if (!el) return
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1
    el.focus({ preventScroll: true })
  }, 100)
}

export function navigateToHash(selector: string): boolean {
  const targetY = resolveHashTargetY(selector)
  return targetY !== null && smoothScrollToY(targetY, () => focusHashSection(selector))
}
