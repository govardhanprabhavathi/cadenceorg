<script setup lang="ts">
import { useDocumentVisibility, useElementSize, useMediaQuery, usePreferredReducedMotion } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { createStoryEngine } from '~/utils/scene/createStoryEngine'
import { PANEL_TEXTURE_NAMES, type AgentsRects, type Rect } from '~/utils/story/customizationAndAgents'
import { initExportSpring, stepExportSpring, type ExportSpringState } from '~/utils/story/exportSpring'
import { exportMorphValue, exportOutValue } from '~/utils/story/exportRing'
import { exportProgress, storyLenisState, storyScrollBounds, storyStageMetrics } from '~/utils/story/timeline'
import { THEME_COLORS } from '~/utils/theme'
import { yieldTurn } from '~/utils/yieldTurn'

const MAX_CONTEXT_RETRIES = 3

const pictures = Array.from({ length: 9 }, (_, i) => `/pictures/${i + 1}.webp`)
const backs = PANEL_TEXTURE_NAMES.map((name) => `/customization/${name}.webp`)

const sceneRef = ref<HTMLCanvasElement | null>(null)
const { width, height } = useElementSize(sceneRef)
const visibility = useDocumentVisibility()
const reduced = usePreferredReducedMotion()
const isCoarse = useMediaQuery('(pointer: coarse)')

const storyScene = useStoryScene()
const storyReady = useStoryReady()
const storyProgress = useStoryProgress()
const storyCategories = useStoryCategories()
const exportJelly = useExportJelly()

const { gsap } = ensureGsap()

let exportSpring: ExportSpringState | null = null
const drawn = ref(false)
const canvasKey = ref(0)
let contextLost = false
let retries = 0
let engine: Awaited<ReturnType<typeof createStoryEngine>> | null = null
let disposed = false

const pointerRaw = { x: 0, y: 0, there: false }
const pointerState = { x: 0, y: 0, vx: 0, vy: 0, active: false }
let prevPointerPos: { x: number; y: number } | null = null

const syncSize = () => {
  if (!engine || !width.value || !height.value) return
  const dpr = Math.min(window.devicePixelRatio || 1, isCoarse.value ? 1.5 : 2)
  engine.resize(width.value, height.value, dpr)
}

const onPointerMove = (e: PointerEvent) => {
  pointerRaw.x = e.clientX
  pointerRaw.y = e.clientY
  pointerRaw.there = e.pointerType === 'mouse' || e.buttons > 0 || e.type === 'pointerdown'
}
const onPointerUp = () => {
  pointerRaw.there = false
}

let canvasOrigin = { left: 0, top: 0 }
const domCache = new Map<string, HTMLElement | null>()

const measureStoryBox = (name: string): Rect | null => {
  let el = domCache.get(name)
  if (!el?.isConnected) {
    el = document.querySelector<HTMLElement>(`[data-story="${name}"]`)
    domCache.set(name, el ?? null)
  }
  const rect = el?.getBoundingClientRect()
  return rect
    ? {
        left: rect.left - canvasOrigin.left,
        top: rect.top - canvasOrigin.top,
        width: rect.width,
        height: rect.height,
      }
    : null
}

const measuredBoxes: {
  wall: Rect | null
  field: Rect | null
  panel: Rect | null
  later: Rect | null
  agents: AgentsRects | null
  phone: Rect | null
  stage: Rect | null
  start: Rect | null
} = {
  wall: null,
  field: null,
  panel: null,
  later: null,
  agents: null,
  phone: null,
  stage: null,
  start: null,
}

const sampleDomLayout = () => {
  if (!engine || visibility.value !== 'visible') return
  const bounds = sceneRef.value?.getBoundingClientRect()
  canvasOrigin = {
    left: bounds?.left ?? 0,
    top: bounds?.top ?? 0,
  }
  measuredBoxes.wall = measureStoryBox('wall')
  measuredBoxes.field = measureStoryBox('categories')
  measuredBoxes.panel = measureStoryBox('panel')
  measuredBoxes.later = measureStoryBox('panel-later')
  const [aPanel, aFrame, aShot, aPic] = ['panel', 'frame', 'shot', 'picture'].map((k) =>
    measureStoryBox(`agents-${k}`)
  )
  measuredBoxes.agents =
    aPanel && aFrame && aShot && aPic
      ? { panel: aPanel, frame: aFrame, shot: aShot, picture: aPic }
      : null
  measuredBoxes.phone = measureStoryBox('devices-phone')
  measuredBoxes.stage = measureStoryBox('export-room')
  measuredBoxes.start = measureStoryBox('start')
}

const resolveStartRect = (): Rect | null => {
  const end = storyStageMetrics.end
  const lenis = storyLenisState.lenis
  if (isCoarse.value || !end || !lenis) return measuredBoxes.start
  const past = lenis.scroll - end.from
  return {
    left: 0,
    top: end.top - Math.min(Math.max(past, 0), end.release),
    width: width.value,
    height: end.height,
  }
}

const buildFrameInput = () => ({
  progress: storyProgress.value,
  wall: measuredBoxes.wall,
  over: storyCategories.value.over,
  pick: storyCategories.value.pick,
  slide: storyCategories.value.slide,
  heights: storyCategories.value.heights,
  field: measuredBoxes.field,
  panel: measuredBoxes.panel,
  later: measuredBoxes.later,
  agents: measuredBoxes.agents,
  phone: measuredBoxes.phone,
  stage: measuredBoxes.stage,
  start: resolveStartRect(),
  jelly: exportJelly.value,
})

const tickScene = (_time: number, dtMs: number) => {
  if (!engine || visibility.value !== 'visible' || window.scrollY >= storyScrollBounds.covers) return
  const dt = Math.min(0.1, dtMs / 1000)
  const { x, y } = pointerRaw
  pointerState.active = pointerRaw.there
  const vx = prevPointerPos && dt > 0 ? (x - prevPointerPos.x) / dt : 0
  const vy = prevPointerPos && dt > 0 ? (y - prevPointerPos.y) / dt : 0
  pointerState.vx += (vx - pointerState.vx) * 0.35
  pointerState.vy += (vy - pointerState.vy) * 0.35
  pointerState.x = x
  pointerState.y = y
  prevPointerPos = pointerState.active ? { x, y } : null

  const heights = storyCategories.value.heights ?? 0
  const exportP = exportProgress(heights)
  const exportTargets = {
    f: exportMorphValue(exportP),
    out: exportOutValue(exportP),
  }
  exportSpring =
    !exportSpring || reduced.value === 'reduce'
      ? initExportSpring(exportTargets.f, exportTargets.out)
      : stepExportSpring(exportSpring, exportTargets, dt)

  const jellyState = {
    f: exportSpring.f.x,
    out: exportSpring.out.x,
  }
  if (Math.abs(jellyState.f - exportJelly.value.f) > 1e-5 || Math.abs(jellyState.out - exportJelly.value.out) > 1e-5) {
    exportJelly.value = jellyState
  }

  engine.frame(loaderState.started ? dt : 0, pointerState, {
    ...buildFrameInput(),
    jelly: jellyState,
  })
  if (!drawn.value) drawn.value = true
}

let boundCanvas: HTMLCanvasElement | null = null

const stopListeners = () => {
  gsap.ticker.remove(sampleDomLayout)
  gsap.ticker.remove(tickScene)
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerdown', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  document.documentElement.removeEventListener('pointerleave', onPointerUp)
}

const unbindContextLost = () => {
  boundCanvas?.removeEventListener('webglcontextlost', onContextLost)
  boundCanvas = null
}

const recoverContext = () => {
  if (!contextLost || disposed || !engine) return
  contextLost = false
  unbindContextLost()
  engine.dispose()
  engine = null
  if (++retries > MAX_CONTEXT_RETRIES) {
    storyScene.value = 'failed'
    return
  }
  booting = false
  canvasKey.value++
}

const onContextLost = (e: Event) => {
  e.stopImmediatePropagation()
  contextLost = true
  drawn.value = false
  stopListeners()
  if (visibility.value === 'visible') recoverContext()
}

watch(visibility, (vis) => {
  if (vis === 'visible') recoverContext()
})

let booting = false
watch(
  sceneRef,
  async (canvas) => {
    if (!canvas || booting) return
    booting = true
    boundCanvas = canvas
    canvas.addEventListener('webglcontextlost', onContextLost)
    await yieldTurn()
    if (disposed) return

    let created: Awaited<ReturnType<typeof createStoryEngine>>
    try {
      created = await createStoryEngine({
        canvas,
        pictures,
        backs,
        count: window.innerWidth < 700 ? 12 : 20,
        still: reduced.value === 'reduce',
        hover: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
        finger: isCoarse.value,
        ground: THEME_COLORS.bg ?? '#ffffff',
        scrim: THEME_COLORS.scrim ?? '#131315',
        ...(isCoarse.value
          ? {
              most: Math.ceil(1.25 * Math.max(window.innerWidth, window.innerHeight) * Math.min(window.devicePixelRatio || 1, 1.5)),
            }
          : {}),
      })
      if (disposed) {
        unbindContextLost()
        created.dispose()
        return
      }
      engine = created
      if (contextLost) {
        if (visibility.value === 'visible') recoverContext()
        return
      }
    } catch (err) {
      console.warn('The scene could not start', err)
      storyScene.value = 'failed'
      return
    }

    storyScene.value = 'on'
    syncSize()
    if (reduced.value !== 'reduce') {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      window.addEventListener('pointerdown', onPointerMove, { passive: true })
      window.addEventListener('pointerup', onPointerUp, { passive: true })
      window.addEventListener('pointercancel', onPointerUp, { passive: true })
      document.documentElement.addEventListener('pointerleave', onPointerUp, { passive: true })
    }
    gsap.ticker.add(sampleDomLayout, false, true)
    gsap.ticker.add(tickScene)
    engine.prepare((p) => {
      if (!retries) storyReady.value = p
    })
  },
  { immediate: true, flush: 'post' }
)

watch([width, height], syncSize)

onBeforeUnmount(() => {
  disposed = true
  stopListeners()
  unbindContextLost()
  engine?.dispose()
  engine = null
})
</script>

<template>
  <canvas
    :key="canvasKey"
    ref="sceneRef"
    :class="['story-scene', { 'is-drawn': drawn }]"
    aria-hidden="true"
    :hidden="storyScene === 'failed'"
  />
</template>

<style scoped>
.story-scene {
  z-index: -1;
  pointer-events: none;
  width: 100%;
  height: 100%;
  display: block;
  position: fixed;
  inset: 0;
}

.story-scene[hidden] {
  display: none;
}

.story-scene:not(.is-drawn) {
  visibility: hidden;
}
</style>
