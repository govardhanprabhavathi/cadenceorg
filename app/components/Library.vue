<script setup lang="ts">
import { CATEGORIES_TIMING, CATEGORY_HOVER_ZOOM, HERO_TIMING, linearBand } from '~/utils/story/timeline'

const { appUrl } = useRuntimeConfig().public
const fallback = useStoryFallback()
const root = ref<HTMLElement | null>(null)
const progress = useStoryProgress()
const categories = useStoryCategories()

useReveal(root, () =>
  Math.min(
    linearBand(progress.value, HERO_TIMING.library),
    1 - linearBand(CATEGORY_HOVER_ZOOM(categories.value.pick), CATEGORIES_TIMING.library)
  )
)
</script>

<template>
  <section ref="root" class="library">
    <div class="library__frame" data-tall>
      <div class="library__wall" data-story="wall">
        <img
          v-if="fallback"
          class="library__wall-image"
          src="/library/wall.webp"
          width="816"
          height="760"
          alt=""
          loading="lazy"
          decoding="async"
        >
      </div>
      <div class="container grid library__container">
        <div class="library__text">
          <div class="library__heading">
            <h2 class="library__title" data-reveal="heading">Jump to<br>the good part</h2>
            <div class="library__copy">
              <p class="library__copy-1" data-reveal="text">
                Curated spatial motion rigs, engineered for visual designers.
              </p>
              <p class="library__copy-2" data-reveal="text">
                Select a rig. Insert your visuals. Bypass blank keyframe timelines
              </p>
            </div>
          </div>
          <div class="library__action" data-reveal="block">
            <AppButton :to="appUrl">Browse scenes</AppButton>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.library {
  height: 100svh;
  position: relative;
  overflow: hidden;
}

.library__frame {
  align-items: center;
  height: 100%;
  padding: 6rem 0;
  display: flex;
  position: relative;
}

@media (width <= 1024px) {
  .library__frame {
    height: auto;
    min-height: 100%;
    padding: 0 0 var(--space-64);
    flex-direction: column;
    align-items: stretch;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .library__frame {
    padding-bottom: var(--space-32);
  }
}

.library__wall {
  visibility: visible;
  pointer-events: none;
  width: 51.5625rem;
  position: absolute;
  top: 0;
  bottom: 0;
  left: -7.1875rem;
}

@media (width <= 1024px) {
  .library__wall {
    flex: 1 0 auto;
    width: auto;
    min-height: 15rem;
    position: relative;
    left: 0;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .library__wall {
    min-height: 10rem;
  }
}

.library__wall-image {
  -o-object-fit: cover;
  object-fit: cover;
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
}

@media (width <= 1024px) {
  .library__container {
    padding-top: 3.5rem;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .library__container {
    padding-top: var(--space-32);
  }
}

.library__text {
  align-items: flex-start;
  gap: var(--space-52);
  flex-direction: column;
  grid-column: 8 / -1;
  display: flex;
}

@media (width <= 1024px) {
  .library__text {
    gap: var(--space-40);
    grid-column: 1 / -1;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .library__text {
    gap: var(--space-28);
  }
}

.library__action {
  display: flex;
}

.library__heading {
  gap: var(--space-40);
  flex-direction: column;
  display: flex;
}

@media (width <= 1024px) {
  .library__heading {
    gap: var(--space-32);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .library__heading {
    gap: var(--space-20);
  }
}

.library__title {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  max-width: 4.77em;
}

@media (width <= 1024px) {
  .library__title {
    font-size: var(--font-size-tablet-h1);
    max-width: none;
  }
}

@media (width <= 640px) {
  .library__title {
    font-size: var(--font-size-mobile-h1);
  }
}

.library__copy {
  --step: 13.8125rem;
  align-items: flex-start;
  gap: var(--space-12);
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  flex-direction: column;
  display: flex;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .library__copy {
    --step: 8.625rem;
  }
}

.library__copy-1,
.library__copy-2 {
  max-width: 16rem;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .library__copy-1,
  .library__copy-2 {
    max-width: 13.75rem;
  }
}

.library__copy-2 {
  margin-left: var(--step);
}
</style>
