<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { NuxtLink } from '#components'
import { ensureGsap } from '~/utils/gsapSetup'
import { isAppHref } from '~/utils/theme'

const props = withDefaults(
  defineProps<{
    kind?: 'primary' | 'secondary'
    size?: 's' | 'm' | 'l'
    to?: string
    arrow?: boolean
  }>(),
  {
    kind: 'primary',
    size: 'm',
    to: undefined,
    arrow: true,
  }
)

const { appUrl } = useRuntimeConfig().public
const { gsap } = ensureGsap()

const ANIM = {
  pull: { s: 8, m: 10, l: 12 },
  hold: 0.18,
  fly: 0.14,
  spring: { duration: 0.75, ease: 'elastic.out(1, 0.32)' },
  slide: { duration: 0.32, ease: 'power3.out' },
}

const skinRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const labelRef = ref<HTMLElement | null>(null)
const arrowStartRef = ref<HTMLElement | null>(null)
const arrowEndRef = ref<HTMLElement | null>(null)

const reduced = usePreferredReducedMotion()
const pull = { start: 0, end: 0 }
let state: 'rest' | 'over' = 'rest'
let pullingSide: 'start' | 'end' | null = null
let activeTl: gsap.core.Timeline | null = null
const { over, listeners } = useHover()

const getRoot = () => skinRef.value?.parentElement ?? null
const syncPullVars = () => {
  const root = getRoot()
  root?.style.setProperty('--pull-start', pull.start.toFixed(2))
  root?.style.setProperty('--pull-end', pull.end.toFixed(2))
}

const releaseSpring = (side: 'start' | 'end') =>
  gsap.to(pull, {
    [side]: 0,
    ...ANIM.spring,
    onUpdate: syncPullVars,
    overwrite: 'auto',
  })

const arrowGapShift = () => {
  if (!arrowEndRef.value || !contentRef.value) return 0
  return arrowEndRef.value.offsetWidth + Number.parseFloat(getComputedStyle(contentRef.value).columnGap)
}

const applyInstant = (targetState: 'over' | 'rest') => {
  activeTl?.kill()
  pullingSide = null
  state = targetState
  gsap.killTweensOf([pull, labelRef.value, arrowStartRef.value, arrowEndRef.value])
  pull.start = pull.end = 0
  syncPullVars()
  gsap.set(labelRef.value, { x: targetState === 'over' ? arrowGapShift() : 0 })
  gsap.set(arrowStartRef.value, { x: 0, opacity: targetState === 'over' ? 1 : 0 })
  gsap.set(arrowEndRef.value, { x: 0, opacity: targetState === 'over' ? 0 : 1 })
}

const abortPull = () => {
  activeTl?.kill()
  const side = pullingSide
  pullingSide = null
  if (side) releaseSpring(side)
  const backArrow = side === 'end' ? arrowEndRef.value : arrowStartRef.value
  gsap.to(backArrow, { x: 0, opacity: 1, ...ANIM.slide, overwrite: 'auto' })
}

const runTransition = (targetState: 'over' | 'rest') => {
  const root = getRoot()
  if (!root || !contentRef.value || !arrowEndRef.value || !arrowStartRef.value || !labelRef.value) return
  const isOver = targetState === 'over'
  const side: 'start' | 'end' = isOver ? 'end' : 'start'
  const dir = isOver ? 1 : -1
  const outArrow = isOver ? arrowEndRef.value : arrowStartRef.value
  const inArrow = isOver ? arrowStartRef.value : arrowEndRef.value
  const remScale = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
  const maxPull = ANIM.pull[props.size]
  const arrowWidth = outArrow.offsetWidth
  const shift = arrowGapShift()
  const outDist =
    (isOver
      ? root.offsetWidth - contentRef.value.offsetLeft - contentRef.value.offsetWidth
      : contentRef.value.offsetLeft) +
    maxPull * remScale -
    arrowWidth / 2

  pullingSide = side
  activeTl = gsap
    .timeline()
    .to(outArrow, { x: dir * outDist, duration: ANIM.hold, ease: 'power2.in', overwrite: 'auto' }, 0)
    .to(
      pull,
      {
        [side]: maxPull,
        duration: ANIM.hold,
        ease: 'power2.in',
        onUpdate: syncPullVars,
        overwrite: 'auto',
      },
      0
    )
    .call(() => {
      pullingSide = null
      state = targetState
      releaseSpring(side)
    }, [], ANIM.hold)
    .to(outArrow, { x: dir * (outDist + arrowWidth + shift), opacity: 0, duration: ANIM.fly, ease: 'power1.out' }, ANIM.hold)
    .to(labelRef.value, { x: isOver ? shift : 0, ...ANIM.slide, overwrite: 'auto' }, ANIM.hold)
    .fromTo(
      inArrow,
      { x: -dir * shift, opacity: 0 },
      { x: 0, opacity: 1, ...ANIM.slide, immediateRender: false, overwrite: 'auto' },
      ANIM.hold
    )
}

watch(over, (hovered) => {
  if (!skinRef.value || !props.arrow) return
  const target: 'over' | 'rest' = hovered ? 'over' : 'rest'
  if (reduced.value === 'reduce') {
    applyInstant(target)
    return
  }
  if (pullingSide) {
    if (target === state) abortPull()
    return
  }
  if (target !== state) runTransition(target)
})

onBeforeUnmount(() => {
  activeTl?.kill()
  gsap.killTweensOf([pull, labelRef.value, arrowStartRef.value, arrowEndRef.value])
})
</script>

<template>
  <component
    :is="to ? NuxtLink : 'button'"
    :to="to"
    :target="isAppHref(to, appUrl) ? '_blank' : undefined"
    :type="to ? undefined : 'button'"
    :class="[
      'app-button',
      `app-button--${kind}`,
      `app-button--${size}`,
      {
        'is-shaded': over,
        'app-button--plain': !arrow,
      },
    ]"
    v-on="listeners"
  >
    <span ref="skinRef" class="app-button__skin" aria-hidden="true" />
    <span class="app-button__frame">
      <span ref="contentRef" class="app-button__content">
        <span ref="arrowStartRef" class="app-button__arrow-start" aria-hidden="true" />
        <span ref="labelRef" class="app-button__label"><slot /></span>
        <span ref="arrowEndRef" class="app-button__arrow-end" aria-hidden="true" />
      </span>
    </span>
  </component>
</template>

<style scoped>
.app-button {
  --pull-start: 0;
  --pull-end: 0;
  --radius: calc(var(--height) / 2);
  --reach-start: calc(var(--pull-start) * 1rem / 16);
  --reach-end: calc(var(--pull-end) * 1rem / 16);
  --tip-start: max(var(--radius) / 2, var(--radius) + var(--pull-start) * 0.075rem);
  --tip-end: max(var(--radius) / 2, var(--radius) + var(--pull-end) * 0.075rem);
  isolation: isolate;
  border-radius: var(--radius-pill);
  white-space: nowrap;
  flex-shrink: 0;
  display: inline-flex;
  position: relative;
}

.app-button:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 2px;
}

.app-button__skin {
  z-index: -1;
  top: 0;
  bottom: 0;
  left: calc(var(--reach-start) * -1);
  right: calc(var(--reach-end) * -1);
  border-radius: var(--tip-start) var(--tip-end) var(--tip-end) var(--tip-start) / var(--radius);
  transform: scaleY(calc(1 - (var(--pull-start) + var(--pull-end)) * 0.003));
  position: absolute;
}

.app-button__skin:after {
  content: "";
  border-radius: inherit;
  background-color: var(--scrim);
  opacity: 0;
  transition: opacity 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  position: absolute;
  inset: 0;
}

@media (prefers-reduced-motion: reduce) {
  .app-button__skin:after {
    transition: none;
  }
}

.app-button.is-shaded .app-button__skin:after {
  opacity: 1;
}

.app-button__frame {
  padding: 0 var(--pad);
  clip-path: inset(0 calc(var(--reach-end) * -1) 0 calc(var(--reach-start) * -1) round var(--tip-start) var(--tip-end) var(--tip-end) var(--tip-start) / var(--radius));
  flex: 1;
  justify-content: center;
  align-items: center;
  display: flex;
}

.app-button__content {
  align-items: center;
  gap: var(--space-10);
  display: inline-flex;
  position: relative;
}

.app-button__label {
  display: inline-block;
}

.app-button__arrow-end,
.app-button__arrow-start {
  font-size: var(--font-size-label);
  display: inline-block;
}

.app-button__arrow-end:before,
.app-button__arrow-start:before {
  content: "→";
}

.app-button__arrow-start {
  opacity: 0;
  position: absolute;
  left: 0;
}

.app-button--plain .app-button__arrow-end,
.app-button--plain .app-button__arrow-start {
  display: none;
}

.app-button--primary {
  color: var(--on-fg);
}

.app-button--primary .app-button__skin {
  background-color: var(--fg);
}

.app-button--secondary {
  color: var(--fg);
}

.app-button--secondary .app-button__skin {
  background-color: var(--glass);
  border: var(--border-hairline) solid var(--hairline);
  -webkit-backdrop-filter: blur(calc(var(--blur-glass) / 2));
  backdrop-filter: blur(calc(var(--blur-glass) / 2));
}

.app-button--secondary .app-button__skin:after {
  inset: calc(var(--border-hairline) * -1);
}

.app-button--s {
  --height: var(--size-button-s);
  --pad: var(--space-16);
  height: var(--height);
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
}

.app-button--s .app-button__content {
  gap: var(--space-8);
}

.app-button--m {
  --height: var(--size-button-m);
  --pad: var(--space-22);
  font-size: var(--font-size-label);
}

.app-button--l,
.app-button--m {
  height: var(--height);
  font-family: var(--font-sans);
  font-weight: 500;
  line-height: var(--leading-label);
}

.app-button--l {
  --height: var(--size-button-l);
  --pad: var(--space-28);
  font-size: var(--font-size-paragraph);
}
</style>
