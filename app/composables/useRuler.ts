import type { ShallowRef } from 'vue'
import type Lenis from 'lenis'
import { useElementSize, usePreferredReducedMotion } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import {
  RULER_CONFIG,
  computeTicks,
  thumbLength,
  thumbMiddle,
  progressFromY,
  swellAt,
  readCssHexColor,
  paintRuler,
} from '~/utils/rulerCanvas'

export const SCROLL_LENIS_KEY = Symbol('cadence-lenis')

export function useLenisInstance(): ShallowRef<Lenis | null> {
  return inject<ShallowRef<Lenis | null>>(SCROLL_LENIS_KEY, shallowRef<Lenis | null>(null))
}

const RULER_PARAMS = {
  ...RULER_CONFIG,
  stays: 1,
  grows: 0.3,
}

export interface RulerSource {
  read: () => { view: number; limit: number; at: number } | null
  scrollTo: (offset: number) => void
  stopped?: () => boolean
}

export function useRuler(
  rootRef: Ref<HTMLElement | null>,
  canvasRef: Ref<HTMLCanvasElement | null>,
  source: RulerSource
) {
  const { gsap } = ensureGsap()
  const motion = usePreferredReducedMotion()
  const { width, height } = useElementSize(rootRef)

  const remScale = computed(() =>
    width.value ? Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 : 0
  )

  const tickY = computed(() => {
    const pitch = RULER_PARAMS.pitch * remScale.value
    const { count, first } = computeTicks(height.value, pitch)
    const dpr = window.devicePixelRatio || 1
    return Array.from({ length: count }, (_, idx) => Math.round((first + idx * pitch) * dpr) / dpr)
  })

  const reveal = { at: 0 }
  let revealTarget = 0
  let revealTween: gsap.core.Tween | null = null
  let isHovering = false
  let isDragging = false
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let hideAt = 0

  const setReveal = (target: number) => {
    if (target === revealTarget) return
    revealTarget = target
    revealTween?.kill()
    revealTween =
      motion.value === 'reduce'
        ? gsap.set(reveal, { at: target })
        : gsap.to(reveal, {
            at: target,
            duration: RULER_PARAMS.grows,
            ease: target ? 'power3.out' : 'power3.in',
          })
  }

  const scheduleHide = () => {
    hideTimer = undefined
    if (isHovering || isDragging) return
    const remaining = hideAt - performance.now()
    if (remaining > 1) {
      hideTimer = setTimeout(scheduleHide, remaining)
    } else {
      setReveal(0)
    }
  }

  const show = () => {
    setReveal(1)
    hideAt = performance.now() + RULER_PARAMS.stays * 1000
    if (!isHovering && !isDragging && !hideTimer) {
      hideTimer = setTimeout(scheduleHide, RULER_PARAMS.stays * 1000)
    }
  }

  const readThumb = () => {
    const state = source.read()
    const track = height.value
    if (!state || state.limit <= 0) return null
    const length = thumbLength(track, state.view, state.limit, RULER_PARAMS.least * remScale.value)
    return {
      length,
      middle: thumbMiddle(Math.min(1, state.at / state.limit), track, length),
      limit: state.limit,
    }
  }

  let lastSignature = ''
  let palette: [[number, number, number], [number, number, number]] | null = null

  const drawFrame = () => {
    const canvas = canvasRef.value
    if (!canvas || !width.value || !height.value) return
    const yList = tickY.value
    const thumb = readThumb()
    const sig = `${thumb?.middle.toFixed(2)} ${thumb?.length.toFixed(2)} ${reveal.at.toFixed(4)} ${yList.length} ${width.value}`
    if (sig === lastSignature) return
    lastSignature = sig
    palette ??= [readCssHexColor('--tick'), readCssHexColor('--fg-muted')]

    const ticks = yList.map((y) => {
      const swell = thumb ? swellAt(y + 0.5 - thumb.middle, thumb.length, RULER_PARAMS.ramp * remScale.value) : 0
      const level = thumb ? reveal.at * (RULER_PARAMS.rest + (RULER_PARAMS.full - RULER_PARAMS.rest) * swell) : 0
      return {
        y,
        length: (width.value * level) / RULER_PARAMS.full,
        swell,
      }
    })

    paintRuler(canvas, width.value, height.value, ticks, 'right', palette)
  }

  let dragOffset = 0

  const scrollToClientY = (clientY: number) => {
    const thumb = readThumb()
    if (!thumb || !rootRef.value) return
    const top = rootRef.value.getBoundingClientRect().top
    source.scrollTo(progressFromY(clientY - top, height.value, thumb.length, dragOffset) * thumb.limit)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (e.buttons === 0) return endDrag()
    scrollToClientY(e.clientY)
  }

  const endDrag = () => {
    if (!isDragging) return
    isDragging = false
    document.documentElement.classList.remove('ruler-grabbing')
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', endDrag)
    window.removeEventListener('pointercancel', endDrag)
    window.removeEventListener('blur', endDrag)
    show()
  }

  watch(tickY, () => {
    lastSignature = ''
  })

  onMounted(() => {
    gsap.ticker.add(drawFrame)
  })

  onBeforeUnmount(() => {
    gsap.ticker.remove(drawFrame)
    revealTween?.kill()
    clearTimeout(hideTimer)
    endDrag()
  })

  return {
    show,
    pressed: (e: PointerEvent) => {
      const thumb = readThumb()
      if (e.button !== 0 || !thumb || source.stopped?.() || !rootRef.value) return
      e.preventDefault()
      const localY = e.clientY - rootRef.value.getBoundingClientRect().top
      dragOffset = Math.abs(localY - thumb.middle) <= thumb.length / 2 ? localY - thumb.middle : 0
      isDragging = true
      document.documentElement.classList.add('ruler-grabbing')
      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', endDrag)
      window.addEventListener('pointercancel', endDrag)
      window.addEventListener('blur', endDrag)
      show()
      scrollToClientY(e.clientY)
    },
    entered: () => {
      isHovering = true
      show()
    },
    left: () => {
      isHovering = false
      show()
    },
  }
}
