<script setup lang="ts">
import { useIntersectionObserver, usePreferredReducedMotion, useResizeObserver } from '@vueuse/core'
import markDark from '~/assets/svg/mark-on-dark.svg'
import { ensureGsap } from '~/utils/gsapSetup'
import { drawLogoMarkCanvas, MARK_GEOMETRY } from '~/utils/logoMarkCanvas'

const { gsap } = ensureGsap()
const reduced = usePreferredReducedMotion()
const boxRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const drawn = ref(false)

let widthPx = 0
let elapsed = 0
let lastAngle = -1
let ticking = false

const STEP_ANGLE = 360 / MARK_GEOMETRY.n
const LOOP_SEC = 1.65

const angleAtTime = (sec: number) => (STEP_ANGLE * sec) / LOOP_SEC % 360

const paint = (angle: number) => {
  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || !widthPx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.setTransform(canvas.width / widthPx, 0, 0, canvas.width / widthPx, 0, 0)
  drawLogoMarkCanvas(ctx, widthPx, angle, 'dark')
  lastAngle = angle
  drawn.value = true
}

const syncSize = () => {
  const canvas = canvasRef.value
  if (!boxRef.value || !canvas) return
  widthPx = boxRef.value.offsetWidth
  canvas.width = canvas.height = Math.round(widthPx * Math.min(window.devicePixelRatio || 1, 3))
  paint(Math.max(lastAngle, 0))
}

const tick = (_time: number, dtMs: number) => {
  elapsed += Math.min(dtMs, 100) / 1000
  const next = reduced.value === 'reduce' ? 0 : angleAtTime(elapsed)
  if (next !== lastAngle) paint(next)
}

const setRunning = (run: boolean) => {
  if (run === ticking) return
  ticking = run
  if (run) gsap.ticker.add(tick)
  else gsap.ticker.remove(tick)
}

useResizeObserver(boxRef, syncSize)
useIntersectionObserver(boxRef, (entries) => setRunning(!!entries.at(-1)?.isIntersecting))
onMounted(syncSize)
onBeforeUnmount(() => setRunning(false))
</script>

<template>
  <span ref="boxRef" :class="['logo-carousel', { 'is-drawn': drawn }]" aria-hidden="true">
    <img class="logo-carousel__still" :src="markDark" alt="" width="24" height="24">
    <canvas ref="canvasRef" class="logo-carousel__canvas" />
  </span>
</template>

<style scoped>
.logo-carousel {
  aspect-ratio: 1;
  display: block;
  position: relative;
}

.logo-carousel__canvas,
.logo-carousel__still {
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
}

.logo-carousel.is-drawn .logo-carousel__still {
  visibility: hidden;
}
</style>
