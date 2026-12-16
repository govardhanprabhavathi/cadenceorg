<script setup lang="ts">
defineProps<{
  open: boolean
}>()
</script>

<template>
  <button
    type="button"
    :class="['app-menu-button', { 'is-open': open }]"
    :aria-expanded="open"
    :aria-label="open ? 'Close the menu' : 'Menu'"
  >
    <span class="app-menu-button__bar" aria-hidden="true" />
    <span class="app-menu-button__bar" aria-hidden="true" />
  </button>
</template>

<style scoped>
.app-menu-button {
  width: var(--size-button-m);
  height: var(--size-button-m);
  border-radius: var(--radius-pill);
  background-color: var(--glass);
  border: var(--border-hairline) solid var(--hairline);
  -webkit-backdrop-filter: blur(calc(var(--blur-glass) / 2));
  backdrop-filter: blur(calc(var(--blur-glass) / 2));
  flex-shrink: 0;
  position: relative;
}

.app-menu-button:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 2px;
}

.app-menu-button__bar {
  background-color: var(--fg);
  width: 1rem;
  height: 0.09375rem;
  margin: -0.046875rem 0 0 -0.5rem;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translateY(-0.203125rem);
}

.app-menu-button__bar:nth-child(2) {
  transform: translateY(0.203125rem);
}

@media (prefers-reduced-motion: reduce) {
  .app-menu-button__bar {
    transition: none;
  }
}

.is-open .app-menu-button__bar {
  transform: rotate(45deg);
}

.is-open .app-menu-button__bar:nth-child(2) {
  transform: rotate(-45deg);
}
</style>
