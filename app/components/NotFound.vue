<script setup lang="ts">
import { formatTimecode, statusToFilmTime } from '~/components/NotFoundFilm.vue'

const props = defineProps<{
  status: number
}>()

const { appUrl } = useRuntimeConfig().public
const isNotFound = computed(() => props.status === 404)
const stopTime = computed(() => statusToFilmTime(props.status))
const parts = computed(() => {
  const formatted = formatTimecode(stopTime.value)
  const quiet = /^[0:]*/.exec(formatted)?.[0] ?? ''
  return {
    quiet,
    loud: formatted.slice(quiet.length),
  }
})
</script>

<template>
  <section class="not-found" aria-labelledby="not-found-title">
    <div class="not-found__body">
      <div class="not-found__words">
        <h1 id="not-found-title" class="not-found__title">
          Nothing renders<br>
          at <span class="not-found__quiet">{{ parts.quiet }}</span>{{ parts.loud }}
        </h1>
        <p class="not-found__text">
          {{ isNotFound ? 'This route isn’t in the sequence.' : 'Playback paused unexpectedly.' }} Return to the home stage,<br
            class="not-found__break"
          >
          or build a scene of your own.
        </p>
        <div class="not-found__actions">
          <AppButton size="l" to="/">Back to home</AppButton>
          <AppButton kind="secondary" size="l" :to="appUrl">Launch studio</AppButton>
        </div>
      </div>
      <NotFoundFilm class="not-found__film" :stop="stopTime" :label="String(status)" />
    </div>
  </section>
</template>

<style scoped>
.not-found {
  --words-gap: var(--space-40);
  --film-gap: var(--space-36);
  min-height: 100svh;
  padding-top: calc(var(--space-20) + var(--size-nav));
  flex-direction: column;
  display: flex;
}

@media (width <= 1024px) {
  .not-found {
    --words-gap: var(--space-32);
    --film-gap: var(--space-64);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .not-found {
    --words-gap: 1.5rem;
    --film-gap: var(--space-36);
    padding-top: calc(var(--space-16) + var(--size-nav));
  }
}

.not-found__body {
  width: 100%;
  padding: var(--space-32) 0;
  margin: auto 0;
}

.not-found__words {
  align-items: center;
  gap: var(--words-gap);
  padding: 0 var(--layout-margin);
  text-align: center;
  flex-direction: column;
  display: flex;
}

.not-found__title {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  color: var(--fg);
  margin: 0;
  line-height: 1;
}

@media (width <= 1024px) {
  .not-found__title {
    font-size: var(--font-size-tablet-h1);
  }
}

@media (width <= 640px) {
  .not-found__title {
    font-size: var(--font-size-mobile-h1);
  }
}

.not-found__quiet {
  color: var(--fg-muted);
}

.not-found__text {
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  color: var(--fg);
  margin: 0;
}

@media (aspect-ratio > 1), (width > 640px) {
  .not-found__break {
    display: none;
  }
}

.not-found__actions {
  gap: var(--space-12);
  display: flex;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .not-found__actions {
    flex-direction: column;
    align-items: center;
  }
}

.not-found__film {
  margin-top: var(--film-gap);
}
</style>
