<script setup lang="ts">
import { HERO_TIMING, linearBand } from '~/utils/story/timeline'

const WORDS = ['Static ', 'artworks ', 'Bring it ', 'to ', 'life'] as const

const root = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const progress = useStoryProgress()
const heroIn = useHeroIn()

const visibleAmount = () => 1 - linearBand(progress.value, HERO_TIMING.hero)

useReveal(root, visibleAmount, {
  intro: () => loaderState.started,
  played: () => {
    heroIn.value = true
  },
})

onBeforeUnmount(() => {
  heroIn.value = false
})

useMarqueePause(track, () => visibleAmount() > 0)
</script>

<template>
  <section ref="root" class="hero">
    <div class="container hero__container" data-tall>
      <h1 class="hero__title">
        <span class="hero__title-group-1" data-reveal="heading">
          <span class="hero__title-sub-1">{{ WORDS[0] }}</span>
          <span class="hero__title-sub-2">{{ WORDS[1] }}</span>
        </span>
        <span class="hero__title-group-2" data-reveal="heading">
          <span class="hero__title-sub-3">{{ WORDS[2] }}</span>
          <span class="hero__title-sub-4">{{ WORDS[3] }}</span>
          <span class="hero__title-sub-5">
            <span aria-hidden="true">(</span>
            <span class="hero__marquee" data-reveal-whole>
              <span class="hero__marquee-size" :data-word="WORDS[4]" aria-hidden="true" />
              <span ref="track" class="hero__marquee-track">
                <span class="hero__marquee-word">{{ WORDS[4] }}</span>
                <span class="hero__marquee-word hero__marquee-copy" :data-word="WORDS[4]" aria-hidden="true" />
              </span>
            </span>
            <span aria-hidden="true">)</span>
          </span>
        </span>
      </h1>

      <div class="hero__texts">
        <p class="hero__text hero__text-1" data-reveal="text">
          Cadence transforms flat layouts into living 3D motion — without touching complex video timelines
        </p>
        <p class="hero__text hero__text-2" data-reveal="text">
          Upload your frames. Choose a choreography. Export loops that move cleanly
        </p>
        <p class="hero__text hero__text-3" data-reveal="text">Zero sign-up needed</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero {
  height: 100svh;
  position: relative;
  overflow: hidden;
}

.hero__container {
  z-index: 2;
  mix-blend-mode: difference;
  color: #f5f5f7;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-40);
  flex-direction: column;
  min-height: 100%;
  padding-top: 8.0625rem;
  padding-bottom: 1.5625rem;
  display: flex;
  position: relative;
}

@media (width <= 1024px) {
  .hero__container {
    padding-top: 8.5rem;
    padding-bottom: 3rem;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .hero__container {
    padding-top: 6.5rem;
    padding-bottom: 2rem;
  }
}

.hero__title {
  width: 100%;
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  justify-content: space-between;
  align-items: center;
  padding: 0 0.1875rem 0 0.125rem;
  display: flex;
  position: relative;
}

@media (width <= 1024px) {
  .hero__title {
    font-size: var(--font-size-tablet-h1);
    align-items: flex-start;
    gap: var(--space-8);
    flex-direction: column;
    padding: 0;
  }
}

@media (width <= 640px) {
  .hero__title {
    font-size: var(--font-size-mobile-h1);
  }
}

.hero__title-group-1 {
  width: min-content;
}

.hero__title-group-2 {
  text-align: right;
  width: 4.7em;
}

@media (width <= 1024px) {
  .hero__title-group-2 {
    align-self: flex-end;
  }
}

.hero__marquee {
  clip-path: inset(-0.5em 0);
  display: inline-block;
  position: relative;
}

.hero__marquee-size {
  visibility: hidden;
}

.hero__marquee-copy:before,
.hero__marquee-size:before {
  content: attr(data-word);
}

.hero__marquee-track {
  white-space: nowrap;
  will-change: transform;
  animation: 3s linear infinite hero-marquee;
  display: flex;
  position: absolute;
  top: 0;
  left: 0;
}

@media (prefers-reduced-motion: reduce) {
  .hero__marquee-track {
    animation: none;
  }
}

.hero__marquee-word {
  padding-right: 0.25em;
}

@keyframes hero-marquee {
  to {
    transform: translate(-50%);
  }
}

.hero__texts {
  --step: 13.875rem;
  gap: var(--space-12);
  flex-direction: column;
  font-weight: 600;
  display: flex;
}

@media (width <= 1024px) {
  .hero__texts {
    --step: 12.5rem;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .hero__texts {
    --step: 6.625rem;
  }
}

.hero__text-1 {
  max-width: 17.375rem;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .hero__text-1 {
    max-width: 14.75rem;
  }
}

.hero__text-2 {
  margin-left: var(--step);
  max-width: 16.0625rem;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .hero__text-2 {
    max-width: 14.375rem;
  }
}

.hero__text-3 {
  margin-left: calc(var(--step) * 2);
}
</style>
