<script setup lang="ts">
import { useEventListener, useMediaQuery, usePreferredReducedMotion, useResizeObserver } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { skewEase } from '~/utils/spring'

const { gsap } = ensureGsap()

const TIMING = {
  duration: 0.6,
  leave: 0.3,
  leaveEase: 'power2.in',
  riseEase: 'power3.out',
  shape: 0.8,
  open: skewEase(0.6),
  shut: skewEase(0.85),
}
const IN_ANIM = { duration: 0.8, ease: skewEase(0.7) }
const OUT_ANIM = { duration: 0.5, ease: 'back.in(1)' }
const GROUP_ANIM = { duration: 0.4, ease: 'power3.inOut' }

const NECESSARY_COOKIES = [
  { name: 'cadence_session', what: 'Keeps your workspace signed in', long: '60 days' },
  { name: 'cadence_oauth', what: 'Completes single sign-on', long: '10 minutes' },
  { name: 'cadence_consent', what: 'Stores your cookie preference', long: '6 months' },
]

const ANALYTICS_COOKIES = [
  { name: '_ga', what: 'Tells visitors apart', long: '6 months' },
  { name: '_ga_*', what: 'Keeps a visit together', long: '6 months' },
]

const { choice, view, open, decide, opener } = useConsent()
const reduced = usePreferredReducedMotion()

const rootRef = ref<HTMLElement | null>(null)
const skinRef = ref<HTMLElement | null>(null)
const barRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const titleRef = ref<HTMLElement | null>(null)
const detailsRef = ref<HTMLElement | null>(null)
const necessaryRef = ref<HTMLElement | null>(null)
const analyticsRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
const rulerRef = ref<HTMLElement | null>(null)
const rulerCanvasRef = ref<HTMLCanvasElement | null>(null)

const isFinePointer = useMediaQuery('(pointer: fine)')

const ruler = useRuler(rulerRef, rulerCanvasRef, {
  read: () => {
    const el = scrollRef.value
    if (!el) return null
    return {
      view: el.clientHeight,
      limit: el.scrollHeight - el.clientHeight,
      at: el.scrollTop,
    }
  },
  scrollTo: (offset) => scrollRef.value?.scrollTo({ top: offset }),
})

useEventListener(scrollRef, 'scroll', ruler.show, { passive: true })

const analyticsEnabled = ref(choice.value?.analytics ?? false)
const expanded = reactive({
  necessary: false,
  analytics: false,
})

const initialP = +(view.value === 'details')
const anim = { p: initialP, g: initialP, y: 0 }
const parseLeaveEase = gsap.parseEase(TIMING.leaveEase)
const parseRiseEase = gsap.parseEase(TIMING.riseEase)

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const px = (n: number) => `${n.toFixed(2)}px`

interface BoxGeometry {
  x: number
  y: number
  w: number
  h: number
  r: number[]
}

const measureBox = (el: HTMLElement): BoxGeometry => {
  const style = getComputedStyle(el)
  const w = el.offsetWidth
  const h = el.offsetHeight
  const r = [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ].map((val) => Math.min(Number.parseFloat(val) || 0, w / 2, h / 2))
  return { x: el.offsetLeft, y: el.offsetTop, w, h, r }
}

const formatClip = (fromBox: BoxGeometry, morphBox: BoxGeometry, offsetY: number) =>
  `inset(${px(morphBox.y - fromBox.y - offsetY)} ${px(fromBox.x + fromBox.w - morphBox.x - morphBox.w)} ${px(
    fromBox.y + offsetY + fromBox.h - morphBox.y - morphBox.h
  )} ${px(morphBox.x - fromBox.x)} round ${morphBox.r.map(px).join(' ')})`

const renderMorph = () => {
  if (!skinRef.value || !barRef.value || !panelRef.value) return
  const barBox = measureBox(barRef.value)
  const panelBox = measureBox(panelRef.value)
  const g = anim.g
  const current: BoxGeometry = {
    x: lerp(barBox.x, panelBox.x, g),
    y: lerp(barBox.y, panelBox.y, g) + anim.y,
    w: Math.max(0, lerp(barBox.w, panelBox.w, g)),
    h: Math.max(0, lerp(barBox.h, panelBox.h, g)),
    r: barBox.r.map((rad, idx) => Math.max(0, lerp(rad, panelBox.r[idx]!, g))),
  }
  skinRef.value.style.cssText = `width:${px(current.w)};height:${px(current.h)};border-radius:${current.r.map(px).join(' ')};transform:translate(${px(current.x)},${px(current.y)})`

  const barShiftY = barBox.h * parseLeaveEase(Math.min(1, anim.p / TIMING.leave)) + anim.y
  const riseK = parseRiseEase(Math.max(0, (anim.p - TIMING.leave) / (1 - TIMING.leave)))
  const panelShiftY = current.y + current.h * (1 - riseK) - panelBox.y

  barRef.value.style.transform = `translateY(${px(barShiftY)})`
  barRef.value.style.clipPath = formatClip(barBox, current, barShiftY)
  barRef.value.style.visibility = anim.p < 1 || view.value === 'bar' ? 'visible' : 'hidden'

  panelRef.value.style.transform = `translateY(${px(panelShiftY)})`
  panelRef.value.style.clipPath = formatClip(panelBox, current, panelShiftY)
  panelRef.value.style.visibility = anim.p > 0 || view.value === 'details' ? 'visible' : 'hidden'
}

const hiddenOffsetY = () => {
  const activeEl = anim.p > 0.5 ? panelRef.value : barRef.value
  return (rootRef.value?.clientHeight ?? 0) - (activeEl?.offsetTop ?? 0) + 40
}

const activeTweens: gsap.core.Tween[] = []
const runTweens = (...targets: gsap.TweenVars[]) => {
  for (const tw of activeTweens.splice(0)) tw.kill()
  for (const vars of targets) {
    activeTweens.push(gsap.to(anim, { ...vars, onUpdate: renderMorph }))
  }
}

const syncFocus = (currentView: 'bar' | 'details' | null) => {
  nextTick(() => {
    renderMorph()
    if (currentView === 'details') titleRef.value?.focus({ preventScroll: true })
    else if (currentView === 'bar') detailsRef.value?.focus({ preventScroll: true })
  })
}

watch(view, (nextView, prevView) => {
  if (nextView && !prevView) {
    analyticsEnabled.value = choice.value?.analytics ?? false
    anim.p = anim.g = +(nextView === 'details')
    if (reduced.value === 'reduce') {
      anim.y = 0
      renderMorph()
    } else {
      runTweens({ y: 0, ...IN_ANIM })
    }
    if (nextView === 'details') syncFocus(nextView)
    return
  }

  if (!nextView) {
    const finishClose = () => {
      open.value = false
      if (opener.value?.isConnected) opener.value.focus({ preventScroll: true })
    }
    if (reduced.value === 'reduce') return finishClose()
    runTweens({ y: hiddenOffsetY(), ...OUT_ANIM, onComplete: finishClose })
    return
  }

  const targetP = +(nextView === 'details')
  if (reduced.value === 'reduce') {
    anim.p = anim.g = targetP
    renderMorph()
  } else {
    runTweens(
      { p: targetP, duration: TIMING.duration * Math.abs(targetP - anim.p), ease: 'none' },
      { g: targetP, duration: TIMING.shape, ease: targetP ? TIMING.open : TIMING.shut }
    )
  }
  syncFocus(nextView)
})

const setGroupOpenInstant = (el: HTMLElement | null, isOpen: boolean) => {
  if (!el) return
  gsap.set(el, { height: isOpen ? 'auto' : 0, overflow: isOpen ? 'visible' : 'hidden' })
}

const toggleGroup = (key: 'necessary' | 'analytics') => {
  const next = (expanded[key] = !expanded[key])
  const el = key === 'necessary' ? necessaryRef.value : analyticsRef.value
  if (!el) return
  if (reduced.value === 'reduce') {
    setGroupOpenInstant(el, next)
    renderMorph()
    return
  }
  gsap.set(el, { overflow: 'hidden' })
  gsap.to(el, {
    height: next ? 'auto' : 0,
    ...GROUP_ANIM,
    overwrite: 'auto',
    onUpdate: renderMorph,
    onComplete: () => {
      setGroupOpenInstant(el, next)
      renderMorph()
    },
  })
}

useEventListener('resize', renderMorph)
useResizeObserver(panelRef, renderMorph)
useEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape' && view.value === 'details') {
    view.value = choice.value ? null : 'bar'
  }
})

onMounted(() => {
  setGroupOpenInstant(necessaryRef.value, expanded.necessary)
  setGroupOpenInstant(analyticsRef.value, false)
  if (reduced.value === 'reduce') {
    renderMorph()
    return
  }
  anim.y = hiddenOffsetY()
  renderMorph()
  runTweens({ y: 0, ...IN_ANIM })
  if (view.value === 'details') syncFocus('details')
})

onBeforeUnmount(() => {
  for (const tw of activeTweens) tw.kill()
  gsap.killTweensOf([necessaryRef.value, analyticsRef.value].filter(Boolean))
})
</script>

<template>
  <div ref="rootRef" class="app-consent">
    <div ref="skinRef" class="app-consent__skin" aria-hidden="true" />

    <section ref="barRef" class="app-consent__bar" aria-label="Cookies" :inert="view !== 'bar' || undefined">
      <p class="app-consent__message">Allow anonymous usage analytics?</p>
      <div class="app-consent__choice">
        <button ref="detailsRef" type="button" class="app-consent__link" aria-haspopup="dialog" @click="view = 'details'">
          Manage
        </button>
        <div class="app-consent__buttons">
          <AppButton size="s" :arrow="false" @click="decide(false)">Reject</AppButton>
          <AppButton size="s" :arrow="false" @click="decide(true)">Accept</AppButton>
        </div>
      </div>
    </section>

    <section
      ref="panelRef"
      class="app-consent__panel"
      role="dialog"
      aria-labelledby="app-consent-title"
      :inert="view !== 'details' || undefined"
    >
      <div ref="scrollRef" :class="['app-consent__scroll', { 'is-ruled': isFinePointer }]" data-lenis-prevent>
        <div class="app-consent__head">
          <h2 id="app-consent-title" ref="titleRef" class="app-consent__title" tabindex="-1">Cookies</h2>
          <button type="button" class="app-consent__link" @click="view = 'bar'">Hide details</button>
        </div>

        <p class="app-consent__text">
          Applies across cadence.io and the studio app. Update anytime via Cookie settings in the footer or Preferences.
        </p>

        <div class="app-consent__group">
          <div class="app-consent__group-head">
            <span class="app-consent__name">Necessary</span>
            <span class="app-consent__state">Always on</span>
          </div>
          <p class="app-consent__text">
            Keeps your workspace active, processes upgrades, and saves your privacy preference. Cadence requires these
            to operate.
          </p>
          <button
            type="button"
            class="app-consent__link"
            aria-controls="app-consent-necessary"
            :aria-expanded="expanded.necessary"
            @click="toggleGroup('necessary')"
          >
            {{ expanded.necessary ? 'Hide cookies' : 'Show cookies' }}
          </button>
          <div id="app-consent-necessary" ref="necessaryRef" class="app-consent__cookies" :inert="!expanded.necessary || undefined">
            <dl class="app-consent__list">
              <div v-for="item in NECESSARY_COOKIES" :key="item.name" class="app-consent__row">
                <dt class="app-consent__cookie">{{ item.name }}</dt>
                <dd class="app-consent__what">{{ item.what }}</dd>
                <dd class="app-consent__long">{{ item.long }}</dd>
              </div>
            </dl>
          </div>
        </div>

        <hr class="app-consent__hairline">

        <div class="app-consent__group">
          <div class="app-consent__group-head">
            <span class="app-consent__name">Analytics</span>
            <AppToggle v-model="analyticsEnabled" label="Analytics" />
          </div>
          <p class="app-consent__text">
            Count visits and see which parts of the site and the editor are used, so we can make them better. Set by
            Google Analytics.
          </p>
          <button
            type="button"
            class="app-consent__link"
            aria-controls="app-consent-analytics"
            :aria-expanded="expanded.analytics"
            @click="toggleGroup('analytics')"
          >
            {{ expanded.analytics ? 'Hide cookies' : 'Show cookies' }}
          </button>
          <div id="app-consent-analytics" ref="analyticsRef" class="app-consent__cookies" :inert="!expanded.analytics || undefined">
            <dl class="app-consent__list">
              <div v-for="item in ANALYTICS_COOKIES" :key="item.name" class="app-consent__row">
                <dt class="app-consent__cookie">{{ item.name }}</dt>
                <dd class="app-consent__what">{{ item.what }}</dd>
                <dd class="app-consent__long">{{ item.long }}</dd>
              </div>
            </dl>
          </div>
        </div>

        <hr class="app-consent__hairline">

        <div class="app-consent__actions">
          <AppButton class="app-consent__save" kind="secondary" :arrow="false" @click="decide(analyticsEnabled)">
            Save choices
          </AppButton>
          <div class="app-consent__buttons">
            <AppButton class="app-consent__all" :arrow="false" @click="decide(false)">Reject all</AppButton>
            <AppButton class="app-consent__all" :arrow="false" @click="decide(true)">Accept all</AppButton>
          </div>
        </div>

        <div class="app-consent__policies">
          <AppLink class="app-consent__policy" to="/legal/cookies">Cookie Policy</AppLink>
          <AppLink class="app-consent__policy" to="/legal/privacy">Privacy Policy</AppLink>
        </div>
      </div>

      <div
        v-if="isFinePointer"
        ref="rulerRef"
        class="app-consent__ruler"
        aria-hidden="true"
        @pointerdown="ruler.pressed"
        @pointerenter="ruler.entered"
        @pointerleave="ruler.left"
      >
        <canvas ref="rulerCanvasRef" class="app-consent__ruler-canvas" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.app-consent {
  z-index: 95;
  pointer-events: none;
  position: fixed;
  inset: 0;
  overflow: hidden;
}

.app-consent__skin {
  background: var(--on-fg);
  box-shadow: var(--shadow-caption);
  position: absolute;
  top: 0;
  left: 0;
}

.app-consent__bar,
.app-consent__panel {
  bottom: 1.25rem;
  left: var(--layout-margin);
  color: var(--fg);
  pointer-events: auto;
  visibility: hidden;
  position: absolute;
}

.app-consent__bar {
  border-radius: var(--radius-pill);
  align-items: center;
  gap: 0.75rem;
  width: max-content;
  padding: 0.375rem 0.375rem 0.375rem 1.25rem;
  display: flex;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-consent__bar {
    right: var(--layout-margin);
    bottom: calc(1rem + env(safe-area-inset-bottom));
    border-radius: var(--radius-xl);
    flex-direction: column;
    align-items: stretch;
    gap: 0.75rem;
    width: auto;
    padding: 1rem;
  }
}

.app-consent__message {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-label);
}

.app-consent__choice {
  justify-content: space-between;
  align-items: center;
  gap: 1.25rem;
  display: flex;
}

.app-consent__buttons {
  gap: 0.5rem;
  display: flex;
}

.app-consent__link {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg);
  text-underline-position: from-font;
  white-space: nowrap;
  background: 0 0;
  text-decoration: underline;
}

.app-consent__link:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 0.25rem;
}

.app-consent__panel {
  border-radius: var(--radius-xl);
  width: 25rem;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-consent__panel {
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    width: auto;
    bottom: 0;
    left: 0;
    right: 0;
  }
}

.app-consent__scroll {
  overscroll-behavior: contain;
  flex-direction: column;
  gap: 1.25rem;
  max-height: calc(100svh - 7.25rem);
  padding: 1.25rem 1.25rem 1.5rem;
  display: flex;
  overflow-y: auto;
}

@media (width <= 1024px) {
  .app-consent__scroll {
    max-height: calc(100svh - 7.5rem);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-consent__scroll {
    max-height: calc(100svh - 5.5rem);
    padding: 1.25rem 1rem calc(1.5rem + env(safe-area-inset-bottom));
    gap: 1.125rem;
  }
}

.app-consent__scroll.is-ruled {
  scrollbar-width: none;
}

.app-consent__scroll.is-ruled::-webkit-scrollbar {
  display: none;
}

.app-consent__ruler {
  cursor: pointer;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  width: 0.875rem;
  position: absolute;
  top: 1.25rem;
  bottom: 1.25rem;
  right: 0;
}

.app-consent__ruler-canvas {
  pointer-events: none;
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
}

.app-consent__group-head,
.app-consent__head {
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  display: flex;
}

.app-consent__title {
  font-size: var(--font-size-body);
  line-height: var(--leading-body);
  outline: none;
}

.app-consent__text,
.app-consent__title {
  font-family: var(--font-sans);
  font-weight: 600;
}

.app-consent__text {
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  color: var(--fg-muted);
}

.app-consent__group {
  flex-direction: column;
  align-items: flex-start;
  gap: 0.625rem;
  display: flex;
}

.app-consent__group-head {
  align-self: stretch;
}

.app-consent__name {
  font-size: var(--font-size-paragraph);
}

.app-consent__name,
.app-consent__state {
  font-family: var(--font-sans);
  font-weight: 500;
  line-height: var(--leading-label);
}

.app-consent__state {
  font-size: var(--font-size-label);
  color: var(--fg-muted);
}

.app-consent__cookies {
  align-self: stretch;
  margin-top: -0.625rem;
  overflow: hidden;
}

.app-consent__list {
  flex-direction: column;
  gap: 0.75rem;
  padding-top: 0.625rem;
  display: flex;
}

.app-consent__row {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  grid-template-columns: 1fr auto;
  grid-template-areas: "cookie long" "what what";
  gap: 0.375rem 1rem;
  display: grid;
}

.app-consent__cookie {
  grid-area: cookie;
}

.app-consent__what {
  color: var(--fg-muted);
  grid-area: what;
}

.app-consent__long {
  color: var(--fg-muted);
  text-align: right;
  white-space: nowrap;
  grid-area: long;
}

.app-consent__hairline {
  background: var(--hairline);
  border: 0;
  flex: none;
  height: 1px;
  margin: 0;
}

.app-consent__actions {
  flex-direction: column;
  gap: 0.5rem;
  display: flex;
}

.app-consent__save {
  width: 100%;
}

.app-consent__all {
  flex: 1;
}

.app-consent__policies {
  gap: 1rem;
  display: flex;
}

.app-consent__policy {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg-muted);
  text-underline-position: from-font;
  text-decoration: underline;
}
</style>
