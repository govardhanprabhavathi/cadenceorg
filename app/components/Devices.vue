<script setup lang="ts">
import { DEVICES_SPEC } from '~/utils/story/devices'
import { EXPORT_SPEC } from '~/utils/story/exportRing'
import { devicesProgress, exportProgress, linearBand } from '~/utils/story/timeline'

const categories = useStoryCategories()
const root = ref<HTMLElement | null>(null)
const words = ref<HTMLElement | null>(null)

const devP = computed(() => devicesProgress(categories.value.heights ?? 0))
const expP = computed(() => exportProgress(categories.value.heights ?? 0))

useReveal(words, () => linearBand(devP.value, DEVICES_SPEC.words) * (1 - linearBand(expP.value, EXPORT_SPEC.leave)))

watch([devP, expP], ([dp, ep]) => {
  if (root.value) {
    root.value.style.visibility = dp >= DEVICES_SPEC.warp.cut && ep < EXPORT_SPEC.leave[1] ? 'visible' : 'hidden'
  }
})
</script>

<template>
  <section ref="root" class="devices" aria-labelledby="devices-title">
    <div class="devices__phone" data-story="devices-phone" aria-hidden="true" />
    <div ref="words" class="devices__words">
      <h2 id="devices-title" class="devices__title" data-reveal="heading">
        Every<br><span aria-hidden="true">→</span> screen
      </h2>
      <div class="devices__copy">
        <p class="devices__text" data-reveal="text">
          Compose on a wide monitor. Review on a tablet. Adjust cues from your phone.
        </p>
        <p class="devices__text" data-reveal="text">
          Open a free workspace to sync scenes seamlessly with 1 GB of private cloud media storage.
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.devices {
  visibility: hidden;
  height: 100svh;
  position: relative;
  overflow: hidden;
}

@media (width <= 1024px) and (aspect-ratio > 1) {
  .devices {
    --phone: min(38.75rem, 74svh);
    --side: calc(50vw - var(--phone) * 303 / 616 / 2 - var(--layout-margin) - 1.5rem);
  }
}

.devices__phone {
  aspect-ratio: 303 / 616;
  visibility: hidden;
  height: min(38.5rem, 80svh);
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

@media (width <= 1024px) {
  .devices__phone {
    height: min(38.75rem, 56svh);
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) {
  .devices__phone {
    height: var(--phone);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .devices__phone {
    height: min(22.5rem, 52svh);
    top: 51.5%;
  }
}

.devices__words {
  position: absolute;
  inset: 0;
}

.devices__title {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  top: 2rem;
  left: var(--layout-margin);
  color: var(--fg);
  margin: 0;
  position: absolute;
}

@media (width <= 1024px) {
  .devices__title {
    font-size: var(--font-size-tablet-h1);
    top: 3rem;
  }
}

@media (width <= 640px) {
  .devices__title {
    font-size: var(--font-size-mobile-h1);
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) {
  .devices__title {
    font-size: min(var(--font-size-tablet-h1), var(--side) / 4.1);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .devices__title {
    top: 2rem;
  }
}

.devices__copy {
  right: calc(var(--layout-margin) + 3.625rem);
  flex-direction: column;
  gap: 0.875rem;
  width: 15.875rem;
  display: flex;
  position: absolute;
  bottom: 2rem;
}

@media (width <= 1024px) {
  .devices__copy {
    right: var(--layout-margin);
    bottom: 3rem;
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) {
  .devices__copy {
    width: min(15.875rem, var(--side));
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .devices__copy {
    left: var(--layout-margin);
    right: var(--layout-margin);
    width: auto;
    bottom: 1.5rem;
  }
}

.devices__text {
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  color: var(--fg);
  margin: 0;
}
</style>
