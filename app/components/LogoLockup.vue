<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'light' | 'dark'
  }>(),
  {
    tone: 'light',
  }
)
</script>

<template>
  <span :class="['logo-lockup', { 'logo-lockup--dark': tone === 'dark' }]">
    <LogoMark :tone="tone" :size="tone === 'dark' ? 24 : 22" />
    <LogoWordmark :tone="tone" />
  </span>
</template>

<style scoped>
.logo-lockup {
  align-items: center;
  gap: 0.292313rem;
  display: inline-flex;
}

.logo-lockup--dark {
  gap: 0.318875rem;
}
</style>
