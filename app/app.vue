<script setup lang="ts">
import { renderThemeTokensCss } from '~/utils/theme'

useHead({
  style: [{ id: 'theme-tokens', innerHTML: renderThemeTokensCss() }],
})

const { open } = useConsent()
</script>

<template>
  <AppNav />
  <ScrollRuler />
  <AppConsent v-if="open" />
  <SmoothScroll>
    <NuxtPage />
  </SmoothScroll>
</template>
