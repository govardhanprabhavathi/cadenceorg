<script setup lang="ts">
import {
  onKeyStroke,
  useElementBounding,
  useEventListener,
  useMediaQuery,
  usePointer,
  usePreferredReducedMotion,
  useResizeObserver,
} from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { storyScrollBounds } from '~/utils/story/timeline'

const { appUrl } = useRuntimeConfig().public
const signInHref = `${appUrl}/?signin`
const links = [
  { label: 'Scenes', to: '/#library' },
  { label: 'Workflow', to: '/#how-it-works' },
  { label: 'MCP', to: '/#mcp' },
  { label: 'Plans', to: '/#pricing' },
  { label: 'Start', to: '/#contact' },
]

const open = ref(false)
const lenis = useLenisInstance()
const isDesktop = useMediaQuery('(width > 1024px)')
const root = ref<HTMLElement | null>(null)
const menuButton = ref<{ $el: HTMLElement } | null>(null)
const { gsap } = ensureGsap()

function stepNavVisibility(state: { shown: boolean; turn: number }, scrollY: number, deadzone: number) {
  if (state.shown ? scrollY <= state.turn : scrollY >= state.turn) {
    return { shown: state.shown, turn: scrollY }
  }
  if (Math.abs(scrollY - state.turn) <= deadzone) return state
  return { shown: !state.shown, turn: scrollY }
}

const reduced = usePreferredReducedMotion()
const scrollY = ref(typeof window === 'undefined' ? 0 : window.scrollY)
useEventListener('scroll', () => { scrollY.value = window.scrollY }, { passive: true })
const { y: pointerY, pointerType } = usePointer({ pointerTypes: ['mouse'] })
const { bottom: navBottom, height: navHeight } = useElementBounding(root, { windowScroll: false })
const navDir = ref({ shown: true, turn: scrollY.value })
let maxScroll = Number.POSITIVE_INFINITY
const updateMaxScroll = () => {
  const { scrollHeight, clientHeight } = document.documentElement
  maxScroll = scrollHeight - clientHeight
}
onMounted(updateMaxScroll)
useEventListener('resize', updateMaxScroll, { passive: true })
useResizeObserver(() => (typeof document !== 'undefined' ? document.body : null), updateMaxScroll)
watch(scrollY, (y) => {
  const clamped = Math.min(Math.max(y, 0), maxScroll)
  navDir.value = stepNavVisibility(navDir.value, clamped, 8)
})

const isHeaderActive = computed(
  () =>
    scrollY.value <= storyScrollBounds.from &&
    (scrollY.value < 20 ||
      navDir.value.shown ||
      (pointerType.value === 'mouse' && pointerY.value < navBottom.value + navHeight.value) ||
      reduced.value === 'reduce')
)

watch(open, (isOpen) => {
  if (isOpen) lenis.value?.stop()
  else lenis.value?.start()
  for (const sibling of Array.from(root.value?.parentElement?.children ?? [])) {
    if (sibling !== root.value) (sibling as HTMLElement).inert = isOpen
  }
})

watch(isDesktop, (desktop) => {
  if (desktop) open.value = false
})

const closeOnLogoClick = () => {
  if (open.value) {
    open.value = false
    lenis.value?.start()
  }
}

const INTRO = {
  wordmark: { at: 0, duration: 0.7, ease: 'back.out(1.7)' },
  letters: {
    at: 0.08,
    link: 0.05,
    duration: 0.7,
    stagger: 0.015,
    ease: 'back.out(1.7)',
    from: { yPercent: 135, scaleY: 1.3 },
  },
  buttons: { at: 0.3, each: 0.06, duration: 0.7, ease: 'power3.out' },
}

const coming = ref(false)
let introTl: gsap.core.Timeline | null = null
const isVisible = (el: Element) => el.getBoundingClientRect().width > 0
const applySlideClip = (el: HTMLElement, pct: number) => {
  el.style.transform = pct ? `translateY(${pct.toFixed(2)}%)` : ''
  el.style.clipPath = pct ? `inset(-6px -6px ${pct.toFixed(2)}% -6px)` : ''
}

const playIntro = (headerEl: HTMLElement) => {
  if (reduced.value === 'reduce') return
  coming.value = true
  const linkGroups = [...headerEl.querySelectorAll<HTMLElement>('.app-nav__link, .app-nav__sign-in')]
    .filter(isVisible)
    .map((el) =>
      el.querySelector('.app-link__words.is-set')
        ? [...el.querySelectorAll<HTMLElement>('.app-link__line:first-child .app-link__char')]
        : [el]
    )
  const wordmarkEl = [...headerEl.querySelectorAll<HTMLElement>('.app-nav__logo .logo-wordmark')].find(isVisible)
  const rightEls = [...headerEl.querySelectorAll<HTMLElement>('.app-nav__right .app-button, .app-nav__menu-button')].filter(isVisible)
  const clipTargets = [...(wordmarkEl ? [wordmarkEl] : []), ...rightEls]
  const clipState = clipTargets.map((el) => ({ p: el === wordmarkEl ? 135 : 110 }))
  const syncClips = () => clipTargets.forEach((el, idx) => applySlideClip(el, clipState[idx]!.p))

  introTl = gsap.timeline({
    onUpdate: syncClips,
    onComplete: () => {
      for (const el of clipTargets) applySlideClip(el, 0)
      gsap.set(linkGroups.flat(), { transformOrigin: '50% 100%' })
      coming.value = false
    },
  })

  const { from, at, link, ...letterOpts } = INTRO.letters
  linkGroups.forEach((chars, idx) =>
    introTl!.fromTo(chars, { ...from, transformOrigin: '50% 0%' }, { yPercent: 0, scaleY: 1, ...letterOpts }, at + idx * link)
  )
  clipTargets.forEach((el, idx) => {
    const spec = el === wordmarkEl ? INTRO.wordmark : INTRO.buttons
    const startAt = el === wordmarkEl ? INTRO.wordmark.at : INTRO.buttons.at + rightEls.indexOf(el) * INTRO.buttons.each
    introTl!.to(clipState[idx]!, { p: 0, duration: spec.duration, ease: spec.ease }, startAt)
  })
  syncClips()
}

watch(
  () => loaderState.nav,
  (ready) => {
    if (ready && root.value) playIntro(root.value)
  }
)

onBeforeUnmount(() => introTl?.kill())

onKeyStroke('Escape', () => {
  if (!open.value) return
  const insideMenu = !!document.activeElement?.closest('.app-menu')
  open.value = false
  if (insideMenu) nextTick(() => menuButton.value?.$el.focus())
})
</script>

<template>
  <header
    ref="root"
    :class="['app-nav', { 'app-nav--active': isHeaderActive || open, 'app-nav--coming': coming }]"
  >
    <div class="app-nav__bar">
      <NuxtLink to="/" class="app-nav__logo" aria-label="cadence, home" @click="closeOnLogoClick">
        <LogoLockup class="app-nav__lockup" />
        <LogoMark :size="36" class="app-nav__mark" />
      </NuxtLink>

      <nav class="app-nav__links" aria-label="Sections">
        <AppLink v-for="item in links" :key="item.to" :to="item.to" class="app-nav__link">
          {{ item.label }}
        </AppLink>
      </nav>

      <div class="app-nav__right">
        <AppLink :to="signInHref" class="app-nav__sign-in">Sign in</AppLink>
        <AppButton :to="appUrl">Launch app</AppButton>
        <AppMenuButton
          ref="menuButton"
          :open="open"
          :aria-controls="open ? 'app-menu' : undefined"
          class="app-nav__menu-button"
          @click="open = !open"
        />
      </div>
    </div>

    <AppMenu :open="open" :links="links" :sign-in="signInHref" @close="open = false" />
  </header>
</template>

<style scoped>
.app-nav {
  --nav-top: var(--space-20);
  z-index: 100;
  top: var(--nav-top);
  left: var(--layout-margin);
  right: var(--layout-margin);
  position: fixed;
}

.app-nav:not(.app-nav--active) {
  pointer-events: none;
}

@media (width <= 1024px) {
  .app-nav {
    --nav-top: 1.5rem;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-nav {
    --nav-top: var(--space-16);
  }
}

.app-nav__bar {
  z-index: 1;
  height: var(--size-nav);
  padding-left: var(--space-22);
  padding-right: var(--space-8);
  border-radius: var(--radius-pill);
  transform: translateY(calc(-100% - var(--nav-top)));
  background-color: var(--glass);
  border: var(--border-hairline) solid var(--hairline);
  -webkit-backdrop-filter: blur(calc(var(--blur-glass) / 2));
  backdrop-filter: blur(calc(var(--blur-glass) / 2));
  justify-content: space-between;
  align-items: center;
  transition: transform 0.45s cubic-bezier(0.16, 1, 0.3, 1);
  display: flex;
  position: relative;
  overflow: clip;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-nav__bar {
    padding-left: var(--space-16);
  }
}

:is(.app-nav--active .app-nav__bar, .app-nav--coming .app-nav__bar, .app-nav:has(:focus-visible) .app-nav__bar) {
  transform: none;
}

.app-nav__logo {
  display: flex;
}

.app-nav__mark {
  display: none;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-nav__mark {
    display: block;
  }
  .app-nav__lockup {
    display: none;
  }
}

.app-nav__links {
  align-items: center;
  gap: var(--space-28);
  display: flex;
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

@media (width <= 1024px) {
  .app-nav__links {
    display: none;
  }
}

.app-nav__right {
  align-items: center;
  gap: var(--space-20);
  display: flex;
}

@media (width <= 1024px) {
  .app-nav__right {
    gap: var(--space-12);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-nav__right {
    gap: var(--space-8);
  }
}

.app-nav__link,
.app-nav__sign-in {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg);
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-nav__sign-in {
    display: none;
  }
}

.app-nav__menu-button {
  display: none;
}

@media (width <= 1024px) {
  .app-nav__menu-button {
    display: block;
  }
}
</style>
