<script setup lang="ts">
import markLight from '~/assets/svg/mark.svg'
import markDark from '~/assets/svg/mark-on-dark.svg'

const props = withDefaults(
  defineProps<{
    tone?: 'light' | 'dark'
    size?: number
  }>(),
  {
    tone: 'light',
    size: 22,
  }
)

const dimension = computed(() => `${props.size / 16}rem`)
</script>

<template>
  <img
    class="logo-mark"
    :src="tone === 'dark' ? markDark : markLight"
    :width="size"
    :height="size"
    :style="{ width: dimension, height: dimension }"
    alt=""
  >
</template>

<style scoped>
.logo-mark {
  flex-shrink: 0;
}
</style>
