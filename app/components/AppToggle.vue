<script setup lang="ts">
defineProps<{
  label: string
}>()

const modelValue = defineModel<boolean>({ default: false })
</script>

<template>
  <button
    type="button"
    role="switch"
    :class="['app-toggle', { 'is-on': modelValue }]"
    :aria-checked="modelValue"
    :aria-label="label"
    @click="modelValue = !modelValue"
  >
    <span class="app-toggle__fill" aria-hidden="true" />
    <span class="app-toggle__knob" aria-hidden="true" />
  </button>
</template>

<style scoped>
.app-toggle {
  --on: 0;
  border-radius: var(--radius-pill);
  background: var(--tick);
  flex: none;
  width: 2.25rem;
  height: 1.25rem;
  position: relative;
}

.app-toggle.is-on {
  --on: 1;
}

.app-toggle:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 0.125rem;
}

.app-toggle__fill {
  border-radius: var(--radius-pill);
  background: var(--fg);
  clip-path: inset(0 calc((1 - var(--on)) * 100%) 0 0 round var(--radius-pill));
  transition: clip-path 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  position: absolute;
  inset: 0;
}

.app-toggle__knob {
  background: var(--on-fg);
  width: 1rem;
  height: 1rem;
  box-shadow: var(--shadow-s);
  transform: translateX(calc(var(--on) * 1rem));
  border-radius: 50%;
  transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  position: absolute;
  top: 0.125rem;
  left: 0.125rem;
}

@media (prefers-reduced-motion: reduce) {
  .app-toggle__fill,
  .app-toggle__knob {
    transition: none;
  }
}
</style>
