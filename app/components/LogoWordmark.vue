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
  <svg
    :class="['logo-wordmark', { 'logo-wordmark--dark': tone === 'dark' }]"
    viewBox="0 0 80 21"
    width="69"
    height="18"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="cadence"
  >
    <text
      x="0"
      y="16.5"
      fill="currentColor"
      font-family="var(--font-sans)"
      font-weight="600"
      font-size="19.5"
      letter-spacing="-0.035em"
    >cadence</text>
  </svg>
</template>

<style scoped>
.logo-wordmark {
  flex-shrink: 0;
  display: block;
  color: var(--logo);
  width: 4.25rem;
  height: 1.125rem;
}

.logo-wordmark--dark {
  color: #f5f5f7;
  width: 4.65rem;
  height: 1.22rem;
}
</style>
