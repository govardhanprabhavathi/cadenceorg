<script setup lang="ts">
const MARQUEE_WORD = 'flows'

const { appUrl } = useRuntimeConfig().public
const track = ref<HTMLElement | null>(null)

useMarqueePause(track)
</script>

<template>
  <section id="contact" class="start" data-story="start" aria-labelledby="start-title">
    <div class="start__content">
      <div class="start__words">
        <h2 id="start-title" class="start__title">
          <span>
            Drop in a frame. Watch
            <span class="start__bracket">
              <span>how it <span aria-hidden="true">(</span></span>
              <span class="start__marquee">
                <span class="start__marquee-size" :data-word="MARQUEE_WORD" aria-hidden="true" />
                <span ref="track" class="start__marquee-track">
                  <span class="start__marquee-word">{{ MARQUEE_WORD }}</span>
                  <span class="start__marquee-word start__marquee-copy" :data-word="MARQUEE_WORD" aria-hidden="true" />
                </span>
              </span>
              <span aria-hidden="true">)</span>
            </span>
          </span>
        </h2>
        <p class="start__text">No onboarding maze. Zero installs. Just an open 3D stage.</p>
      </div>

      <div class="start__actions">
        <AppButton size="l" :to="appUrl">Launch studio</AppButton>
        <AppButton kind="secondary" size="l" :to="appUrl">Browse scenes</AppButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.start {
  height: 100svh;
  min-height: 35rem;
  margin-top: 2rem;
  position: relative;
}

.start__content {
  height: 100%;
  padding: 0 var(--layout-margin);
  pointer-events: none;
  justify-content: center;
  gap: 3.25rem;
  position: relative;
}

.start__content,
.start__words {
  flex-direction: column;
  align-items: center;
  display: flex;
}

.start__words {
  gap: 2.5rem;
}

.start__title {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  color: var(--on-media);
  mix-blend-mode: difference;
  text-align: center;
  width: min(48.125rem, 100%);
  margin: 0;
}

@media (width <= 1024px) {
  .start__title {
    font-size: var(--font-size-tablet-h1);
  }
}

@media (width <= 640px) {
  .start__title {
    font-size: var(--font-size-mobile-h1);
  }
}

.start__bracket {
  white-space: nowrap;
}

.start__marquee {
  clip-path: inset(-0.5em 0);
  display: inline-block;
  position: relative;
}

.start__marquee-size {
  visibility: hidden;
}

.start__marquee-copy:before,
.start__marquee-size:before {
  content: attr(data-word);
}

.start__marquee-track {
  white-space: nowrap;
  will-change: transform;
  animation: 3s linear infinite start-marquee;
  display: flex;
  position: absolute;
  top: 0;
  left: 0;
}

@media (prefers-reduced-motion: reduce) {
  .start__marquee-track {
    animation: none;
  }
}

.start__marquee-word {
  padding-right: 0.25em;
}

@keyframes start-marquee {
  to {
    transform: translate(-50%);
  }
}

.start__text {
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  width: min(25.4375rem, 100%);
  color: var(--fg);
  text-align: center;
  margin: 0;
}

.start__actions {
  pointer-events: auto;
  grid-auto-columns: 1fr;
  grid-auto-flow: column;
  gap: 0.75rem;
  display: grid;
}

@media (width <= 460px) {
  .start__actions {
    grid-auto-flow: row;
  }
}
</style>
