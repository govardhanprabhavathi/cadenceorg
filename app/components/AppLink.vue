<script setup lang="ts">
import type { VNode } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { NuxtLink } from '#components'
import { ensureGsap } from '~/utils/gsapSetup'
import { measureCharPositions } from '~/utils/kerning'
import { isAppHref } from '~/utils/theme'
import { yieldTurn } from '~/utils/yieldTurn'

const props = withDefaults(
  defineProps<{
    to?: string
    motion?: 'roll' | 'line' | 'arrow'
  }>(),
  {
    to: undefined,
    motion: 'roll',
  }
)

const { appUrl } = useRuntimeConfig().public
const { gsap } = ensureGsap()

const TIMING = {
  stagger: 0.025,
  come: { duration: 0.7, ease: 'back.out(1.7)' },
  go: { duration: 0.45, ease: 'power3.out' },
  away: 135,
  stretch: 1.3,
  font: 1.5,
}
const LINE_TIMING = {
  go: { duration: 0.35, ease: 'power2.in' },
  come: { duration: 0.45, ease: 'power3.out' },
}
const ARROW_TIMING = {
  duration: 0.32,
  ease: 'power3.out',
}

const wordsRef = ref<HTMLElement | null>(null)
const labelRef = ref<HTMLElement | null>(null)
const slotRef = ref<HTMLElement | null>(null)
const arrowRef = ref<HTMLElement | null>(null)

const { over, listeners } = useHover()
const reduced = usePreferredReducedMotion()
const slots = useSlots()

function extractText(nodes: VNode[] | undefined): string {
  return (nodes ?? [])
    .map((n) =>
      typeof n.children === 'string'
        ? n.children
        : Array.isArray(n.children)
          ? extractText(n.children as VNode[])
          : ''
    )
    .join('')
}

function segmentChars(nodes: VNode[] | undefined): string[] {
  const seg = new Intl.Segmenter()
  return Array.from(seg.segment(extractText(nodes)), (s) => s.segment).filter((c) => c.trim())
}

const isSet = ref(false)
const chars = { now: [] as HTMLElement[], next: [] as HTMLElement[] }

const roll = (hovered: boolean, immediate = false) => {
  if (!chars.now.length) return
  const up = { yPercent: -TIMING.away, scaleY: TIMING.stretch }
  const down = { yPercent: TIMING.away, scaleY: TIMING.stretch }
  const rest = { yPercent: 0, scaleY: 1 }
  const [outEls, inEls] = hovered ? [chars.now, chars.next] : [chars.next, chars.now]

  if (immediate || reduced.value === 'reduce') {
    gsap.set(outEls, hovered ? up : down)
    gsap.set(inEls, rest)
    return
  }

  gsap.to(outEls, { ...(hovered ? up : down), ...TIMING.go, stagger: TIMING.stagger, overwrite: 'auto' })
  gsap.to(inEls, { ...rest, ...TIMING.come, stagger: TIMING.stagger, overwrite: 'auto' })
}

const moveArrow = (hovered: boolean) => {
  if (!slotRef.value || !arrowRef.value || !labelRef.value) return
  const shift = (slotRef.value.offsetWidth + Number.parseFloat(getComputedStyle(slotRef.value).marginRight)) / 2
  const targets = {
    label: { x: hovered ? shift : 0 },
    arrow: { x: hovered ? 0 : -arrowRef.value.offsetWidth, opacity: hovered ? 1 : 0 },
  }
  if (reduced.value === 'reduce') {
    gsap.set(labelRef.value, targets.label)
    gsap.set(arrowRef.value, targets.arrow)
    return
  }
  gsap.to(labelRef.value, { ...targets.label, ...ARROW_TIMING, overwrite: 'auto' })
  gsap.to(arrowRef.value, { ...targets.arrow, ...ARROW_TIMING, overwrite: 'auto' })
}

let lineTl: gsap.core.Timeline | null = null
const sweepLine = () => {
  const el = labelRef.value
  if (!el || lineTl || reduced.value === 'reduce') return
  lineTl = gsap
    .timeline({ onComplete: () => { lineTl = null } })
    .to(el, { '--from': 1, ...LINE_TIMING.go })
    .set(el, { '--from': 0, '--to': 0 })
    .to(el, { '--to': 1, ...LINE_TIMING.come })
}

watch(over, (hovered) => {
  if (props.motion === 'arrow') {
    if (labelRef.value) moveArrow(hovered)
  } else if (props.motion === 'line') {
    if (hovered) sweepLine()
  } else {
    roll(hovered)
  }
})

let resizeObserver: ResizeObserver | null = null

const measureRoll = (wordsEl: HTMLElement, textEl: HTMLElement) => {
  const lefts = measureCharPositions(textEl)
  const [nowRow, nextRow] = Array.from(wordsEl.querySelectorAll('.app-link__line'), (el) =>
    Array.from(el.children) as HTMLElement[]
  )
  if (!nowRow || !nextRow || nowRow.length !== lefts.length) return
  const baseLeft = textEl.getBoundingClientRect().left
  const fontSize = Number.parseFloat(getComputedStyle(textEl).fontSize)
  for (const row of [nowRow, nextRow]) {
    row.forEach((el, idx) => {
      el.style.left = `${(lefts[idx]! - baseLeft) / fontSize}em`
    })
  }
  chars.now = nowRow
  chars.next = nextRow
  gsap.set(nowRow, { transformOrigin: '50% 100%', force3D: false })
  gsap.set(nextRow, { transformOrigin: '50% 0%', force3D: false })
  roll(over.value, true)
  isSet.value = true
}

onMounted(async () => {
  if (props.motion !== 'roll') return
  await Promise.race([
    document.fonts?.ready ?? Promise.resolve(),
    new Promise<void>((resolve) => setTimeout(resolve, TIMING.font * 1000)),
  ])
  await yieldTurn()
  const wordsEl = wordsRef.value
  const textEl = wordsEl?.querySelector<HTMLElement>('.app-link__text')
  if (!wordsEl || !textEl) return
  if (textEl.getClientRects().length) {
    measureRoll(wordsEl, textEl)
    return
  }
  resizeObserver = new ResizeObserver(() => {
    if (textEl.getClientRects().length) {
      resizeObserver?.disconnect()
      resizeObserver = null
      measureRoll(wordsEl, textEl)
    }
  })
  resizeObserver.observe(wordsEl)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  lineTl?.kill()
  gsap.killTweensOf([...chars.now, ...chars.next, labelRef.value, arrowRef.value].filter(Boolean))
})
</script>

<template>
  <component
    :is="to ? NuxtLink : 'button'"
    :to="to"
    :target="isAppHref(to, appUrl) ? '_blank' : undefined"
    :type="to ? undefined : 'button'"
    :class="['app-link', `app-link--${motion}`]"
    v-on="listeners"
  >
    <span v-if="motion === 'roll'" ref="wordsRef" :class="['app-link__words', { 'is-set': isSet }]">
      <span class="app-link__text"><slot /></span>
      <span class="app-link__lines" aria-hidden="true">
        <span v-for="lineKey in ['now', 'next']" :key="lineKey" class="app-link__line">
          <span
            v-for="(ch, idx) in segmentChars(slots.default?.())"
            :key="idx"
            class="app-link__char"
            :data-char="ch"
          />
        </span>
      </span>
    </span>
    <span v-else-if="motion === 'line'" ref="labelRef" class="app-link__label app-link__label--line">
      <slot />
    </span>
    <span v-else ref="labelRef" class="app-link__label">
      <span ref="slotRef" class="app-link__slot" aria-hidden="true">
        <span ref="arrowRef" class="app-link__arrow">→</span>
      </span>
      <slot />
    </span>
  </component>
</template>

<style scoped>
:where(button.app-link) {
  color: inherit;
  font: inherit;
  text-align: inherit;
  background: 0 0;
  border: 0;
  padding: 0;
}

.app-link {
  white-space: nowrap;
  display: inline-flex;
}

.app-link:focus-visible {
  outline-offset: 0.25rem;
  outline: 2px solid;
}

.app-link__words {
  display: inline-block;
  position: relative;
}

.app-link__words.is-set .app-link__text {
  color: #0000;
}

.app-link__lines {
  visibility: hidden;
  clip-path: inset(-0.15em -0.15em -0.2em);
  position: absolute;
  inset: 0;
}

.app-link__words.is-set .app-link__lines {
  visibility: inherit;
}

.app-link__line {
  position: absolute;
  inset: 0;
}

.app-link__char {
  position: absolute;
  top: 0;
  left: 0;
}

.app-link__char:before {
  content: attr(data-char);
}

.app-link__label {
  display: inline-block;
  position: relative;
}

.app-link__label--line {
  --from: 0;
  --to: 1;
}

.app-link__label--line:after {
  content: "";
  height: var(--border-hairline);
  clip-path: inset(0 calc((1 - var(--to)) * 100%) 0 calc(var(--from) * 100%));
  background-image: linear-gradient(90deg, currentColor 50%, #0000 50%);
  background-size: 0.375rem 100%;
  position: absolute;
  bottom: -0.125rem;
  left: 0;
  right: 0;
}

.app-link__slot {
  margin-right: var(--space-6);
  align-items: center;
  display: flex;
  position: absolute;
  top: 0;
  bottom: 0;
  right: 100%;
  overflow: clip;
}

.app-link__arrow {
  opacity: 0;
  display: inline-block;
  transform: translate(-100%);
}
</style>
