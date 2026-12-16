<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import {
  RULER_CONFIG,
  computeTicks,
  paintRuler,
  readCssHexColor,
  swellAt,
} from '~/utils/rulerCanvas'

const props = withDefaults(
  defineProps<{
    middle: number | null
    grown?: number
  }>(),
  {
    grown: 1,
  }
)

const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const { width, height } = useElementSize(root)

const remScale = computed(() =>
  height.value ? Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 : 0
)

const ticks = computed(() => {
  const pitch = RULER_CONFIG.pitch * remScale.value
  const { count, first } = computeTicks(height.value, pitch)
  if (!count) return []
  const dpr = window.devicePixelRatio || 1
  return Array.from({ length: count }, (_, idx) => {
    const y = Math.round((first + idx * pitch) * dpr) / dpr
    const swell =
      props.middle === null ? 0 : swellAt(y + 0.5 - props.middle, RULER_CONFIG.least * remScale.value, RULER_CONFIG.ramp * remScale.value)
    const span = props.grown * (RULER_CONFIG.rest + (RULER_CONFIG.full - RULER_CONFIG.rest) * swell)
    return {
      y,
      length: (width.value * span) / RULER_CONFIG.full,
      swell,
    }
  })
})

let palette: [[number, number, number], [number, number, number]] | null = null

watchEffect(() => {
  const el = canvas.value
  const list = ticks.value
  if (el && width.value && height.value) {
    palette ??= [readCssHexColor('--tick'), readCssHexColor('--fg-muted')]
    paintRuler(el, width.value, height.value, list, 'left', palette)
  }
})
</script>

<template>
  <div ref="root" class="app-ruler" aria-hidden="true">
    <canvas ref="canvas" class="app-ruler__canvas" />
  </div>
</template>

<style scoped>
.app-ruler {
  flex: none;
  width: 1.25rem;
  position: relative;
}

.app-ruler__canvas {
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
}
</style>
