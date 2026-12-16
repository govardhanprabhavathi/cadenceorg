<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'

export interface SwitchOption {
  label: string
  badge?: string
}

const props = defineProps<{
  options: SwitchOption[]
  edges: [number, number]
  name?: string
  picked?: number
  size?: 'l'
}>()

const emit = defineEmits<{
  pick: [index: number]
}>()

const keyNextIndex = (current: number, key: string, count: number): number | null => {
  if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % count
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

const root = ref<HTMLElement | null>(null)
const pill = ref<HTMLElement | null>(null)
const light = ref<HTMLElement | null>(null)

const boxes: Array<{ left: number; right: number; top: number; bottom: number }> = []
const containerSize = { width: 0, height: 0 }
const styleCache = new Map<HTMLElement, string>()

const setCss = (el: HTMLElement | null, css: string) => {
  if (el && styleCache.get(el) !== css) {
    styleCache.set(el, css)
    el.style.cssText = css
  }
}

const interpolateEdge = (pos: number, key: 'left' | 'right') => {
  const idx = Math.max(0, Math.min(boxes.length - 1, Math.floor(pos)))
  const a = boxes[idx]
  const b = boxes[Math.min(boxes.length - 1, idx + 1)]
  return !a || !b ? 0 : a[key] + (b[key] - a[key]) * (pos - idx)
}

const updateClip = () => {
  const first = boxes[0]
  if (!first) return
  const left = interpolateEdge(props.edges[0], 'left')
  const right = interpolateEdge(props.edges[1], 'right')
  setCss(pill.value, `left:${left.toFixed(2)}px;width:${(right - left).toFixed(2)}px;`)
  setCss(
    light.value,
    `clip-path:inset(${first.top}px ${(containerSize.width - right).toFixed(2)}px ${containerSize.height - first.bottom}px ${left.toFixed(2)}px round 999px);`
  )
}

const measure = () => {
  containerSize.width = root.value?.offsetWidth ?? 0
  containerSize.height = root.value?.offsetHeight ?? 0
  boxes.length = 0
  for (const el of Array.from(root.value?.querySelectorAll<HTMLElement>('.app-switch__dark > *') ?? [])) {
    boxes.push({
      left: el.offsetLeft,
      right: el.offsetLeft + el.offsetWidth,
      top: el.offsetTop,
      bottom: el.offsetTop + el.offsetHeight,
    })
  }
  updateClip()
}

useResizeObserver(root, measure)
onMounted(measure)
watch(() => props.edges, updateClip, { deep: true })

const onKeyDown = (e: KeyboardEvent) => {
  if (!props.name) return
  const next = keyNextIndex(props.picked ?? 0, e.key, props.options.length)
  if (next === null) return
  e.preventDefault()
  emit('pick', next)
  root.value?.querySelectorAll<HTMLElement>('.app-switch__dark > *')[next]?.focus()
}
</script>

<template>
  <div
    ref="root"
    :class="['app-switch', { 'app-switch--l': size === 'l' }]"
    :role="name ? 'radiogroup' : undefined"
    :aria-label="name"
    :aria-hidden="name ? undefined : 'true'"
  >
    <span ref="pill" class="app-switch__pill" aria-hidden="true" />
    <div class="app-switch__dark">
      <component
        :is="name ? 'button' : 'span'"
        v-for="(opt, idx) in options"
        :key="opt.label"
        :type="name ? 'button' : undefined"
        :role="name ? 'radio' : undefined"
        :aria-checked="name ? idx === picked : undefined"
        :tabindex="name ? (idx === picked ? 0 : -1) : undefined"
        class="app-switch__option"
        @click="name && emit('pick', idx)"
        @keydown="onKeyDown"
      >
        <span class="app-switch__label">{{ opt.label }}</span>
        <span v-if="opt.badge" class="app-switch__badge">{{ opt.badge }}</span>
      </component>
    </div>
    <div ref="light" class="app-switch__light" aria-hidden="true">
      <span v-for="opt in options" :key="opt.label" class="app-switch__option">
        <span class="app-switch__label">{{ opt.label }}</span>
        <span v-if="opt.badge" class="app-switch__badge">{{ opt.badge }}</span>
      </span>
    </div>
  </div>
</template>

<style scoped>
.app-switch {
  background: var(--on-fg);
  box-shadow: var(--shadow-caption);
  display: inline-flex;
  position: relative;
}

.app-switch,
.app-switch__pill {
  border-radius: var(--radius-pill);
}

.app-switch__pill {
  background: var(--fg);
  position: absolute;
  top: 0.25rem;
  bottom: 0.25rem;
}

.app-switch__dark,
.app-switch__light {
  gap: 0.125rem;
  padding: 0.25rem;
  display: flex;
}

.app-switch__light {
  pointer-events: none;
  position: absolute;
  inset: 0;
}

.app-switch__option {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  border-radius: var(--radius-pill);
  color: var(--fg);
  white-space: nowrap;
  cursor: default;
  background: 0 0;
  border: 0;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.875rem;
  display: flex;
  position: relative;
}

.app-switch__option:is(button) {
  cursor: pointer;
}

.app-switch__option:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 0.125rem;
}

.app-switch__label {
  opacity: 0.55;
}

.app-switch__badge {
  border-radius: var(--radius-pill);
  background: var(--fg);
  color: var(--on-fg);
  padding: 0.125rem 0.5rem;
}

.app-switch__light .app-switch__option {
  color: var(--on-fg);
}

.app-switch__light .app-switch__label {
  opacity: 1;
}

.app-switch__light .app-switch__badge {
  background: var(--on-fg);
  color: var(--fg);
}

.app-switch--l .app-switch__pill {
  top: 0.375rem;
  bottom: 0.375rem;
}

@media (width < 800px), (width <= 1024px) and (height < 600px) {
  .app-switch--l .app-switch__pill {
    top: 0.25rem;
    bottom: 0.25rem;
  }
}

.app-switch--l .app-switch__dark,
.app-switch--l .app-switch__light {
  gap: 0.25rem;
  padding: 0.375rem;
}

@media (width < 800px), (width <= 1024px) and (height < 600px) {
  .app-switch--l .app-switch__dark,
  .app-switch--l .app-switch__light {
    gap: 0.125rem;
    padding: 0.25rem;
  }
}

.app-switch--l .app-switch__option {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-control);
  height: 3.625rem;
  padding: 0 var(--space-20);
  line-height: 1.25;
}

@media (width < 800px), (width <= 1024px) and (height < 600px) {
  .app-switch--l .app-switch__option {
    height: 1.9375rem;
    font-size: var(--font-size-label);
    padding: 0 0.8125rem;
  }
}

.app-switch--l .app-switch__label {
  opacity: 1;
}
</style>
