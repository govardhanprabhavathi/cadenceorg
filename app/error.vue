<script setup lang="ts">
import { renderThemeTokensCss } from '~/utils/theme'

const props = defineProps<{
  error?: {
    status?: number
    statusCode?: number
  }
}>()

const status = computed(() => props.error?.status ?? props.error?.statusCode ?? 500)

useHead({
  style: [{ id: 'theme-tokens', innerHTML: renderThemeTokensCss() }],
})

useSeoMeta({
  title: () => (status.value === 404 ? 'Frame missing — cadence' : 'Playback interrupted — cadence'),
  robots: 'noindex',
})
</script>

<template>
  <AppNav />
  <main>
    <NotFound :status="status" />
    <AppFooter />
  </main>
</template>
