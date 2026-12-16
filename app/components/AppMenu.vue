<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'

export interface NavLinkItem {
  label: string
  to: string
}

defineProps<{
  open: boolean
  links: NavLinkItem[]
  signIn: string
}>()

const emit = defineEmits<{
  close: []
}>()

const { gsap } = ensureGsap()
const reduced = usePreferredReducedMotion()

const MENU_TIMING = {
  stretch: { duration: 0.42, ease: 'power3.out' },
  drop: { at: 0.16, duration: 0.8, ease: 'elastic.out(1, 0.6)' },
  round: { duration: 0.5, ease: 'power2.out' },
  pinch: {
    px: 6,
    to: { duration: 0.16, ease: 'power2.out' },
    back: { duration: 0.7, ease: 'elastic.out(1, 0.45)' },
  },
  give: {
    amount: 0.06,
    to: { duration: 0.16, ease: 'power2.in' },
    back: { duration: 0.6, ease: 'elastic.out(1, 0.4)' },
  },
  scrim: { duration: 0.35, ease: 'power2.out' },
  letters: {
    at: 0.14,
    link: 0.05,
    duration: 0.7,
    stagger: 0.015,
    ease: 'back.out(1.7)',
    from: { yPercent: 135, scaleY: 1.3 },
  },
  rule: { at: 0.3, duration: 0.6, ease: 'power3.out' },
  button: { at: 0.34, duration: 0.7, ease: 'power3.out' },
  out: { duration: 0.3, ease: 'power2.out', stagger: 0.008, link: 0.03 },
  lift: { at: 0.02, duration: 0.36, ease: 'back.in(1.4)' },
  shrink: { at: 0.06, duration: 0.38, ease: 'power2.inOut' },
  absorb: 0.38,
  unscrim: { at: 0.15, duration: 0.3, ease: 'power2.in' },
  wait: 0.3,
}

let activeTl: gsap.core.Timeline | null = null
let absorbTl: gsap.core.Timeline | null = null
let stopWaiting: (() => void) | null = null

const queryParts = (root: HTMLElement) => {
  const links = Array.from(root.querySelectorAll<HTMLElement>('.app-menu__link'))
  return {
    panel: root.querySelector<HTMLElement>('.app-menu__panel')!,
    scrim: root.querySelector<HTMLElement>('.app-menu__scrim')!,
    bar: root.closest('.app-nav')?.querySelector<HTMLElement>('.app-nav__bar') ?? null,
    links,
    words: links.map((link) =>
      link.querySelector('.app-link__words.is-set')
        ? Array.from(link.querySelectorAll<HTMLElement>('.app-link__line:first-child .app-link__char'))
        : [link]
    ),
    rule: root.querySelector<HTMLElement>('.app-menu__rule'),
    button: Array.from(root.querySelector('.app-menu__sign-in')?.children ?? []) as HTMLElement[],
    sign: root.querySelector<HTMLElement>('.app-menu__sign-in'),
  }
}

const morphState = { top: 0, bottom: 0, round: 0, pinch: 0, give: 0 }

const syncBarScale = (bar: HTMLElement | null) => () => {
  if (!bar) return
  bar.style.transformOrigin = morphState.give ? '50% 0%' : ''
  bar.style.scale = morphState.give ? `1 ${(1 + MENU_TIMING.give.amount * morphState.give).toFixed(4)}` : ''
}

const createPanelUpdater = (panel: HTMLElement, bar: HTMLElement | null) => {
  const barHeight = bar?.offsetHeight ?? 0
  const cornerRadius = Number.parseFloat(getComputedStyle(panel).borderTopLeftRadius)
  const [panelTop, panelHeight] = [panel.offsetTop, panel.offsetHeight]
  const updateBar = syncBarScale(bar)

  return () => {
    updateBar()
    if (morphState.top === 1 && morphState.bottom === 1 && morphState.round === 1 && !morphState.pinch) {
      gsap.set(panel, { clearProps: 'transform,clipPath' })
      return
    }
    const y = panelTop * morphState.top
    const bottomY = Math.min(Math.max(barHeight + (panelTop + panelHeight - barHeight) * morphState.bottom, y), y + panelHeight)
    const r = barHeight / 2 + (cornerRadius - barHeight / 2) * morphState.round
    const px = MENU_TIMING.pinch.px * morphState.pinch
    panel.style.transform = `translateY(${(y - panelTop).toFixed(2)}px)`
    panel.style.clipPath = `inset(0px ${px.toFixed(2)}px ${(y + panelHeight - bottomY).toFixed(2)}px ${px.toFixed(2)}px round ${r.toFixed(2)}px)`
  }
}

const waitForLinksReady = (root: HTMLElement, cb: () => void) => {
  const startedAt = gsap.ticker.time
  const check = () => {
    const links = root.querySelectorAll('.app-menu__link')
    if (
      root.querySelectorAll('.app-menu__link .app-link__words.is-set').length < links.length &&
      gsap.ticker.time - startedAt < MENU_TIMING.wait
    ) {
      return
    }
    cancel()
    cb()
  }
  const cancel = () => {
    gsap.ticker.remove(check)
    stopWaiting = null
  }
  stopWaiting = cancel
  gsap.ticker.add(check)
}

const onEnter = (el: Element, done: () => void) => {
  const root = el as HTMLElement
  activeTl?.kill()
  absorbTl?.kill()
  if (reduced.value === 'reduce') return done()

  const parts = queryParts(root)
  const updatePanel = createPanelUpdater(parts.panel, parts.bar)
  Object.assign(morphState, { top: 0, bottom: 0, round: 0, pinch: 0, give: 0 })
  updatePanel()
  gsap.set(parts.scrim, { opacity: 0 })
  gsap.set(parts.links, { autoAlpha: 0 })

  waitForLinksReady(root, () => {
    const readyParts = queryParts(root)
    const { from, at, link, ...letterEase } = MENU_TIMING.letters
    const { drop, pinch, give } = MENU_TIMING
    const { at: ruleAt, ...ruleOpts } = MENU_TIMING.rule
    const { at: btnAt, ...btnOpts } = MENU_TIMING.button

    gsap.set(readyParts.links, { autoAlpha: 1 })
    if (readyParts.sign) gsap.set(readyParts.sign, { clipPath: 'inset(-6px)' })

    activeTl = gsap
      .timeline({
        onUpdate: updatePanel,
        onComplete: () => {
          updatePanel()
          if (readyParts.sign) gsap.set(readyParts.sign, { clearProps: 'clipPath' })
          gsap.set(readyParts.words.flat(), { transformOrigin: '50% 100%' })
          done()
        },
      })
      .fromTo(readyParts.scrim, { opacity: 0 }, { opacity: 1, ...MENU_TIMING.scrim }, 0)
      .to(morphState, { bottom: 1, ...MENU_TIMING.stretch }, 0)
      .to(morphState, { round: 1, ...MENU_TIMING.round }, 0)
      .to(morphState, { pinch: 1, ...pinch.to }, 0)
      .to(morphState, { give: 1, ...give.to }, 0)
      .to(morphState, { top: 1, duration: drop.duration, ease: drop.ease }, drop.at)
      .to(morphState, { pinch: 0, ...pinch.back }, drop.at)
      .to(morphState, { give: 0, ...give.back }, drop.at)

    readyParts.words.forEach((wordChars, idx) =>
      activeTl!.fromTo(
        wordChars,
        { ...from, transformOrigin: '50% 0%' },
        { yPercent: 0, scaleY: 1, ...letterEase },
        at + idx * link
      )
    )
    if (readyParts.rule) {
      activeTl.fromTo(readyParts.rule, { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, ...ruleOpts }, ruleAt)
    }
    if (readyParts.button.length) {
      activeTl.fromTo(readyParts.button, { yPercent: 110 }, { yPercent: 0, ...btnOpts }, btnAt)
    }
  })
}

const onLeave = (el: Element, done: () => void) => {
  const root = el as HTMLElement
  stopWaiting?.()
  activeTl?.kill()
  if (reduced.value === 'reduce') return done()

  const { panel, bar, scrim, words, rule, button, sign } = queryParts(root)
  const updatePanel = createPanelUpdater(panel, bar)
  gsap.set(scrim, { pointerEvents: 'none' })
  if (sign) gsap.set(sign, { clipPath: 'inset(-6px)' })

  const { duration, ease, stagger, link } = MENU_TIMING.out
  const { lift, shrink, pinch, give, unscrim } = MENU_TIMING

  activeTl = gsap.timeline({
    onUpdate: updatePanel,
    onComplete: () => {
      updatePanel()
      done()
    },
  })

  words.forEach((wordChars, idx) =>
    activeTl!.to(
      wordChars,
      { ...MENU_TIMING.letters.from, transformOrigin: '50% 0%', duration, ease, stagger },
      idx * link
    )
  )
  if (rule) activeTl.to(rule, { scaleX: 0, transformOrigin: '100% 50%', duration, ease }, 0)
  if (button.length) activeTl.to(button, { yPercent: 110, duration, ease }, 0)

  activeTl
    .to(morphState, { top: 0, duration: lift.duration, ease: lift.ease }, lift.at)
    .to(morphState, { bottom: 0, duration: shrink.duration, ease: shrink.ease }, shrink.at)
    .to(morphState, { round: 0, duration: shrink.duration, ease: 'power2.in' }, shrink.at)
    .to(morphState, { pinch: 1, ...pinch.to }, shrink.at)
    .to(morphState, { pinch: 0, duration: 0.2, ease: 'power2.in' }, shrink.at + pinch.to.duration)
    .call(() => {
      absorbTl = gsap
        .timeline({ onUpdate: syncBarScale(bar) })
        .to(morphState, { give: 1, duration: 0.08, ease: 'power2.out' })
        .to(morphState, { give: 0, ...give.back })
    }, [], MENU_TIMING.absorb)
    .to(scrim, { opacity: 0, duration: unscrim.duration, ease: unscrim.ease }, unscrim.at)
}

onBeforeUnmount(() => {
  stopWaiting?.()
  activeTl?.kill()
  absorbTl?.kill()
})
</script>

<template>
  <Transition :css="false" @enter="onEnter" @leave="onLeave">
    <div v-if="open" class="app-menu">
      <div class="app-menu__scrim" aria-hidden="true" @click="emit('close')" />
      <nav id="app-menu" class="app-menu__panel" aria-label="Sections" data-lenis-prevent>
        <ul class="app-menu__links">
          <li v-for="item in links" :key="item.to">
            <AppLink :to="item.to" class="app-menu__link" @click="emit('close')">{{ item.label }}</AppLink>
          </li>
        </ul>
        <hr class="app-menu__rule">
        <AppButton kind="secondary" size="l" :to="signIn" class="app-menu__sign-in">Sign in</AppButton>
      </nav>
    </div>
  </Transition>
</template>

<style scoped>
.app-menu__scrim {
  background-color: var(--scrim);
  position: fixed;
  inset: 0;
}

.app-menu__panel {
  top: calc(100% + var(--space-8));
  align-items: flex-start;
  gap: var(--space-12);
  max-height: calc(100svh - var(--nav-top) * 2 - var(--size-nav) - var(--space-8));
  overscroll-behavior: contain;
  padding: var(--space-32) var(--space-32) var(--space-48);
  border-radius: var(--radius-xl);
  background-color: var(--glass);
  border: var(--border-hairline) solid var(--hairline);
  -webkit-backdrop-filter: blur(calc(var(--blur-glass) / 2));
  backdrop-filter: blur(calc(var(--blur-glass) / 2));
  flex-direction: column;
  display: flex;
  position: absolute;
  left: 0;
  right: 0;
  overflow-y: auto;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-menu__panel {
    gap: var(--space-16);
    padding: var(--space-22);
  }
}

.app-menu__links {
  gap: var(--space-12);
  overflow-clip-margin: 0.3em;
  flex-direction: column;
  display: flex;
  overflow: clip;
}

.app-menu__link {
  color: var(--fg);
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h2);
  line-height: 1;
}

@media (width <= 1024px) {
  .app-menu__link {
    font-size: var(--font-size-tablet-h2);
  }
}

@media (width <= 640px) {
  .app-menu__link {
    font-size: var(--font-size-mobile-h2);
  }
}

.app-menu__rule {
  background-color: var(--hairline);
  border: 0;
  align-self: stretch;
  height: 1px;
  margin: 0;
  display: none;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-menu__rule {
    display: block;
  }
}

.app-menu__sign-in {
  display: none;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-menu__sign-in {
    display: inline-flex;
  }
}
</style>
