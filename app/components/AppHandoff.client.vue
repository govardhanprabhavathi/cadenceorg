<script setup lang="ts">
import { useEventListener, useMediaQuery, useResizeObserver } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { storyLenisState, storyScrollBounds } from '~/utils/story/timeline'

const DESKTOP_HANDOFF_MQ = '(width >= 1100px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

const HANDOFF_SPEC = {
  rest: { scale: 0.66, radius: 20 },
  leaves: 0.75,
  capsule: { bottom: 24, height: 40, shadow: 24 },
  bar: {
    fills: 700,
    idle: 0.09,
    drain: 0.9,
    preview: 0.3,
    omega: 9,
    zeta: 0.8,
    expand: 1,
    delay: 0.1,
  },
}

const SCREENSHOT_DIMS = [1280, 1440, 1512, 1728, 1920, 2560].flatMap((w) => [
  [w, Math.round(w / 1.6)] as const,
  [w, Math.round(w / 1.85)] as const,
  [w, Math.round((w * 3) / 4)] as const,
])

const pickNearestScreenshot = (w: number, h: number): [number, number] => {
  const score = (dim: readonly [number, number]) =>
    2 * Math.abs(Math.log(dim[0] / w)) + Math.abs(Math.log(dim[1] / h))
  const candidates = SCREENSHOT_DIMS.filter(([sw, sh]) => (w * sh) / sw >= h - 0.5)
  const minAspect = Math.min(...SCREENSHOT_DIMS.map(([sw, sh]) => sw / sh))
  const pool = candidates.length ? candidates : SCREENSHOT_DIMS.filter(([sw, sh]) => sw / sh <= minAspect + 1e-9)
  const best = pool.reduce((acc, item) => (score(item) < score(acc) ? item : acc))
  return [best[0], best[1]]
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const quadInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const screenSize = ({ width, aspect }: { width: number; aspect: number }) => ({ width, height: width / aspect })
const restScale = (viewH: number, fullH: number) => HANDOFF_SPEC.rest.scale * Math.min(1, viewH / fullH)
const restGap = (viewH: number, fullH = viewH) => (viewH - restScale(viewH, fullH) * fullH) / 2
const screenOffsetY = (overY: number, opts: { height: number; footer: number; rest: number }) =>
  Math.max(0, opts.height - opts.footer - Math.max(0, overY) - opts.rest)
const zoneHeight = ({ height, rest }: { height: number; rest: number }) => height - rest

const computeMorph = (
  t: number,
  env: { width: number; height: number; unit: number; rest: number; aspect: number }
) => {
  const box = screenSize(env)
  const minScale = restScale(env.height, box.height)
  const scale = minScale + (1 - minScale) * t
  return {
    ...box,
    scale,
    x: ((1 - scale) * env.width) / 2,
    y: env.rest * (1 - t),
    radius: HANDOFF_SPEC.rest.radius * env.unit * Math.sqrt(Math.max(0, 1 - t)),
    capsule: quadInOut(clamp01((t - HANDOFF_SPEC.leaves) / (1 - HANDOFF_SPEC.leaves))),
  }
}

const footerLift = (t: number, { rest }: { rest: number }) => {
  const k = clamp01(t)
  return rest * (1 - (1 - k) * (1 - k))
}

interface BarState {
  want: number
  at: number
  v: number
  idle: number
}

const INITIAL_BAR: BarState = { want: 0, at: 0, v: 0, idle: 0 }

const pushScroll = (state: BarState, delta: number): BarState =>
  delta <= 0
    ? state
    : { ...state, want: Math.min(1, state.want + delta / HANDOFF_SPEC.bar.fills), idle: 0 }

const stepBar = (state: BarState, dt: number): BarState => {
  const { idle: maxIdle, drain, omega, zeta } = HANDOFF_SPEC.bar
  const nextIdle = state.idle + dt
  const target = state.want < 1 && nextIdle > maxIdle ? Math.max(0, state.want - dt / drain) : state.want
  let { at, v } = state
  const substeps = Math.max(1, Math.ceil(dt * 240))
  for (let i = 0; i < substeps; i++) {
    const h = dt / substeps
    v += (omega * omega * (target - at) - 2 * zeta * omega * v) * h
    at += v * h
  }
  return { want: target, at, v, idle: nextIdle }
}

const barSettled = (s: BarState) => s.want === 0 && Math.abs(s.at) < 0.001 && Math.abs(s.v) < 0.01

const { gsap } = ensureGsap()
const { appUrl, handoffFrame } = useRuntimeConfig().public
const destHref = `${appUrl}/?from=site`

const activeDesktop = useMediaQuery(DESKTOP_HANDOFF_MQ)
const darkMode = useMediaQuery('(prefers-color-scheme: dark)')

const zoneRef = ref<HTMLElement | null>(null)
const layerRef = ref<HTMLElement | null>(null)
const screenRef = ref<HTMLAnchorElement | null>(null)
const capsuleRef = ref<HTMLElement | null>(null)
const fillRef = ref<HTMLElement | null>(null)

const prefetched = ref(false)
const imgDim = ref<[number, number]>([1440, 900])
const imgSrc = computed(() => `/handoff/${imgDim.value.join('x')}-${darkMode.value ? 'dark' : 'light'}.webp`)

let footerEl: HTMLElement | null = null
let footerHeight = 0
let zoneStartY = Number.POSITIVE_INFINITY
let zoneEndY = Number.POSITIVE_INFINITY
let restMarginY = 0
let remScale = 1
let screenAspect = 16 / 10
let barState = INITIAL_BAR
const expandAnim = { q: 0, f: 0, on: false }
let navigated = false

const readEnv = () => ({
  width: window.innerWidth,
  height: window.innerHeight,
  unit: remScale,
  rest: restMarginY,
  aspect: screenAspect,
})

const measureZone = () => {
  const zone = zoneRef.value
  if (!zone || !activeDesktop.value) {
    storyScrollBounds.from = storyScrollBounds.covers = zoneStartY = zoneEndY = Number.POSITIVE_INFINITY
    return
  }
  footerEl = zone.previousElementSibling as HTMLElement | null
  const viewH = window.innerHeight
  footerHeight = footerEl?.offsetHeight ?? 0
  imgDim.value = pickNearestScreenshot(window.innerWidth, viewH)
  screenAspect = handoffFrame ? window.innerWidth / viewH : imgDim.value[0] / imgDim.value[1]
  restMarginY = restGap(viewH, screenSize(readEnv()).height)
  const h = zoneHeight({ height: viewH, rest: restMarginY })
  zone.style.height = `${h}px`
  zoneStartY = zone.getBoundingClientRect().top + window.scrollY - viewH
  zoneEndY = zoneStartY + h
  remScale = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
  storyScrollBounds.from = zoneStartY
  storyScrollBounds.covers = footerEl ? footerEl.getBoundingClientRect().top + window.scrollY : Number.POSITIVE_INFINITY
  updateVisuals()
}

const { track } = useAnalytics()
const navigateToApp = () => {
  if (navigated) return
  navigated = true
  track('handoff')
  window.location.assign(destHref)
}

const warmupApp = () => {
  if (prefetched.value) return
  prefetched.value = true
  if (HTMLScriptElement.supports?.('speculationrules')) {
    const script = document.createElement('script')
    script.type = 'speculationrules'
    script.textContent = JSON.stringify({
      prerender: [{ urls: [destHref] }],
      prefetch: [{ urls: [destHref] }],
    })
    document.head.append(script)
  } else {
    const link = document.createElement('link')
    link.rel = 'prefetch'
    link.href = destHref
    document.head.append(link)
  }
}

let layerVisible = false
let lastFooterShift = 0

const updateVisuals = () => {
  const sy = window.scrollY
  if (sy > zoneStartY - window.innerHeight) warmupApp()
  const layer = layerRef.value
  if (!layer || !screenRef.value) return
  if (sy > zoneStartY !== layerVisible) {
    layerVisible = sy > zoneStartY
    layer.style.visibility = layerVisible ? 'visible' : ''
  }

  const m = computeMorph(expandAnim.on ? expandAnim.q : barState.at * HANDOFF_SPEC.bar.preview, readEnv())
  const lift = footerLift(expandAnim.on ? expandAnim.f : barState.at, { rest: restMarginY })
  const dy = screenOffsetY(sy - zoneStartY, { height: window.innerHeight, footer: footerHeight, rest: restMarginY })

  screenRef.value.style.height = `${m.height}px`
  screenRef.value.style.transform = `translate(${m.x}px, ${m.y + dy}px) scale(${m.scale})`
  screenRef.value.style.setProperty('--scale', String(m.scale))
  screenRef.value.style.setProperty('--corner', `${m.radius / m.scale}px`)

  const { bottom, height: capH, shadow } = HANDOFF_SPEC.capsule
  if (capsuleRef.value) {
    capsuleRef.value.style.transform = `translate(-50%, ${m.capsule * (bottom + capH + shadow) * remScale}px)`
  }
  if (fillRef.value) {
    fillRef.value.style.transform = `scaleX(${expandAnim.on ? 1 : Math.max(0, barState.want)})`
  }

  const roundedShift = Math.round(lift * 10) / 10
  if (footerEl && roundedShift !== lastFooterShift) {
    lastFooterShift = roundedShift
    footerEl.style.transform = roundedShift ? `translate3d(0, ${-roundedShift}px, 0)` : ''
  }
}

const tangentCurve = (slope: number) => (t: number) =>
  slope * t + (3 - 2 * slope) * t * t + (slope - 2) * t * t * t

const startExpand = () => {
  if (expandAnim.on) return
  const { preview, expand, delay } = HANDOFF_SPEC.bar
  expandAnim.q = barState.at * preview
  expandAnim.f = Math.min(1, Math.max(0, barState.at))
  expandAnim.on = true
  document.documentElement.classList.add('is-opening')
  storyLenisState.lenis?.stop()
  const slopeFor = (dist: number, vel: number) => Math.min(3, Math.max(0, (vel * expand) / Math.max(1e-6, dist)))

  gsap.to(expandAnim, {
    f: 1,
    duration: expand,
    ease: tangentCurve(slopeFor(1 - expandAnim.f, barState.v)),
  })
  gsap.to(expandAnim, {
    q: 1,
    duration: expand,
    ease: tangentCurve(slopeFor(1 - expandAnim.q, barState.v * preview)),
    onUpdate: updateVisuals,
    onComplete: () => {
      gsap.delayedCall(delay, navigateToApp)
    },
  })
}

const isAtBottom = () => {
  const lenis = storyLenisState.lenis
  return window.scrollY >= zoneEndY - 1 && (!lenis || Math.abs(lenis.velocity) <= 0.5)
}

const feedScrollDelta = (delta: number) => {
  if (!expandAnim.on && !navigated && activeDesktop.value && delta > 0 && isAtBottom()) {
    barState = pushScroll(barState, delta)
  }
}

const normalizeWheelY = (e: WheelEvent) =>
  e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1)

const KEY_STEPS: Record<string, (viewH: number) => number> = {
  ArrowDown: () => 100,
  PageDown: (viewH) => 0.8 * viewH,
  ' ': (viewH) => 0.8 * viewH,
  End: (viewH) => viewH,
}

const onKeyDown = (e: KeyboardEvent) => {
  const fn = KEY_STEPS[e.key]
  const target = e.target as HTMLElement | null
  if (!fn || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return
  if (target?.closest('input, textarea, select, button, [contenteditable]')) return
  if (expandAnim.on) {
    e.preventDefault()
    return
  }
  feedScrollDelta(fn(window.innerHeight))
}

const tickHandoff = (_time: number, dtMs: number) => {
  if (expandAnim.on || (barState.want === 0 && barSettled(barState))) return
  barState = stepBar(barState, Math.min(0.1, dtMs / 1000))
  if (barSettled(barState)) barState = INITIAL_BAR
  updateVisuals()
  if (barState.want >= 1) startExpand()
}

useLenisInstance()
useEventListener('scroll', updateVisuals, { passive: true })
useEventListener('wheel', (e: WheelEvent) => feedScrollDelta(normalizeWheelY(e)), { passive: true })
useEventListener('keydown', onKeyDown)
useEventListener('resize', measureZone, { passive: true })
useResizeObserver(() => (typeof document !== 'undefined' ? document.body : null), measureZone)
useEventListener('pageshow', (e: PageTransitionEvent) => {
  if (!e.persisted) return
  gsap.killTweensOf(expandAnim)
  document.documentElement.classList.remove('is-opening')
  storyLenisState.lenis?.start()
  navigated = expandAnim.on = false
  expandAnim.q = expandAnim.f = 0
  barState = INITIAL_BAR
  updateVisuals()
})

watch(activeDesktop, () => nextTick(measureZone))

onMounted(() => {
  measureZone()
  gsap.ticker.add(tickHandoff)
})

onBeforeUnmount(() => {
  gsap.ticker.remove(tickHandoff)
  gsap.killTweensOf(expandAnim)
  if (footerEl) footerEl.style.transform = ''
  storyScrollBounds.from = storyScrollBounds.covers = Number.POSITIVE_INFINITY
})
</script>

<template>
  <template v-if="activeDesktop">
    <div ref="zoneRef" class="handoff" aria-hidden="true" />
    <div ref="layerRef" class="handoff-layer" aria-hidden="true">
      <a ref="screenRef" class="handoff-layer__screen" :href="destHref" tabindex="-1" @click.prevent="startExpand">
        <iframe v-if="prefetched && handoffFrame" class="handoff-layer__frame" :src="handoffFrame" tabindex="-1" />
        <img v-else-if="prefetched" class="handoff-layer__frame" :src="imgSrc" alt="">
      </a>
      <div ref="capsuleRef" class="handoff-layer__capsule">
        <span class="handoff-layer__label">Launching cadence</span>
        <span class="handoff-layer__track">
          <span ref="fillRef" class="handoff-layer__fill" />
        </span>
      </div>
    </div>
  </template>
</template>

<style scoped>
.handoff {
  z-index: 1;
  background: var(--bg);
  position: relative;
}

.handoff-layer {
  z-index: 1;
  visibility: hidden;
  pointer-events: none;
  position: fixed;
  inset: 0;
}

.handoff-layer__screen {
  --scale: 0.66;
  --corner: 1.25rem;
  border-radius: var(--corner);
  background: var(--bg);
  width: 100vw;
  height: 100vh;
  box-shadow: 0 calc(0.125rem / var(--scale)) calc(0.25rem / var(--scale)) #00000014;
  transform-origin: 0 0;
  will-change: transform;
  pointer-events: auto;
  cursor: pointer;
  display: block;
  position: absolute;
  top: 0;
  left: 0;
  overflow: hidden;
}

.handoff-layer__frame {
  -o-object-fit: cover;
  object-fit: cover;
  -o-object-position: 50% 0;
  object-position: 50% 0;
  pointer-events: none;
  border: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.handoff-layer__capsule {
  align-items: center;
  gap: var(--space-12);
  padding: var(--space-12) var(--space-20);
  border-radius: var(--radius-pill);
  background: var(--on-fg);
  box-shadow: var(--shadow-caption);
  display: flex;
  position: absolute;
  bottom: 1.5rem;
  left: 50%;
  transform: translate(-50%);
}

.handoff-layer__label {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-label);
  color: var(--fg);
  white-space: nowrap;
}

.handoff-layer__track {
  border-radius: var(--radius-pill);
  background: var(--border);
  width: 3.5rem;
  height: 0.1875rem;
  overflow: hidden;
}

.handoff-layer__fill {
  background: var(--fg);
  transform-origin: 0;
  height: 100%;
  transition: transform 0.12s linear;
  display: block;
  transform: scaleX(0);
}
</style>
