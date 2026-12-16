import { usePreferredReducedMotion } from '@vueuse/core'
import type { Ref } from 'vue'
import { ensureGsap } from '~/utils/gsapSetup'
import { measureCharPositions, applyKerningCompensation } from '~/utils/kerning'
import { skewEase, stepSpringSecondOrder, springSettled } from '~/utils/spring'
import { yieldTurn } from '~/utils/yieldTurn'

export const REVEAL_SPEC = {
  letters: {
    duration: 1.4,
    stagger: 0.025,
    from: { yPercent: 50, scaleY: 1.4 },
    ease: skewEase(0.5),
    out: (u: number) => 1 - (1 - u) ** 2,
    fade: { u: [0.03, 0.3] as [number, number], f: [0.2, 0.8] as [number, number] },
    showed: 0.88,
    lead: 0.8,
  },
  lines: {
    duration: 0.8,
    stagger: 0.04,
    from: { yPercent: 120 },
    ease: 'power3.out',
  },
  scatter: {
    fade: 0.5,
    follow: 0.85,
    leads: 1.2,
    room: 'power3.inOut',
    grow: {
      duration: 1,
      from: 0.75,
      arrow: 0,
      ease: skewEase(0.5),
    },
  },
  blocks: {
    from: { yPercent: 110 },
  },
  overlap: 0.5,
  follow: 0.2,
  still: 0.4,
  intro: 1.2,
  font: 1.5,
  settle: 0.2,
  lands: 3,
  turn: 0.02,
  faint: 0.001,
  holds: 12,
  back: 0.15,
}

function collectCleanText(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement
  for (const hidden of clone.querySelectorAll('[aria-hidden="true"]')) hidden.remove()
  for (const br of clone.querySelectorAll('br')) br.replaceWith(' ')
  for (const marked of clone.querySelectorAll('[data-reveal]')) marked.append(' ')
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function addScreenReaderClones(root: HTMLElement): void {
  const seen = new Set<HTMLElement>()
  for (const target of root.querySelectorAll<HTMLElement>('[data-reveal="heading"], [data-reveal="text"]')) {
    const headingParent = target.parentElement?.closest<HTMLElement>('h1, h2, h3, h4, h5, h6')
    seen.add(headingParent && root.contains(headingParent) ? headingParent : target)
  }
  for (const el of seen) {
    if (el.closest('[aria-hidden="true"]')) continue
    const levelMatch = /^H([1-6])$/.exec(el.tagName)?.[1]
    const srEl = document.createElement(levelMatch ? 'span' : el.tagName)
    if (levelMatch) {
      srEl.setAttribute('role', 'heading')
      srEl.setAttribute('aria-level', levelMatch)
    }
    srEl.className = 'sr-only'
    srEl.textContent = collectCleanText(el)
    if (el.id) {
      srEl.id = el.id
      el.removeAttribute('id')
    }
    el.setAttribute('aria-hidden', 'true')
    el.after(srEl)
  }
}

function deterministicHash(index: number): number {
  const raw = Math.sin(index * 12.9898 + 78.233) * 43758.5453
  return raw - Math.floor(raw)
}

interface GlyphTrack {
  start: number
  duration: number
  ease: (u: number) => number
  rise?: { yPercent: number; scaleY: number }
  grow?: number
  fades?: number
  set: {
    y: (val: number) => void
    sx: (val: number) => void
    sy: (val: number) => void
    o: (val: number) => void
  }
  was: string
  u: number
  f: number
  turned: number
  base: number
}

export interface UseRevealOptions {
  intro?: boolean | (() => boolean)
  scatter?: boolean
  lags?: number
  lands?: number
  placed?: (el: HTMLElement) => [number, number]
  played?: () => void
}

export function useReveal(
  rootRef: Ref<HTMLElement | null>,
  progressSource: () => number,
  options: UseRevealOptions = {}
) {
  const { gsap, SplitText } = ensureGsap()
  const reduced = usePreferredReducedMotion()

  const splits: Array<{ revert: () => void }> = []
  let timeline: gsap.core.Timeline | null = null
  let tracks: GlyphTrack[] = []
  let observer: ResizeObserver | null = null
  let prevWidth = 0
  let settleTimer: ReturnType<typeof setTimeout> | undefined
  let settleAt = 0
  let disposed = false
  const introGate = { at: options.intro ? 0 : 1 }
  let introTween: gsap.core.Tween | null = null
  let stopWatch: (() => void) | null = null

  const queryReveal = (root: HTMLElement, kind: string) =>
    Array.from(root.querySelectorAll<HTMLElement>(`[data-reveal="${kind}"]`))

  const build = async (root: HTMLElement, waitFrame?: () => Promise<void>) => {
    const headings = queryReveal(root, 'heading')
    const texts = queryReveal(root, 'text')
    const blocks = queryReveal(root, 'block')

    const tl = gsap.timeline({ paused: true, defaults: { force3D: false } })
    const markDuration = (at: number) => tl.call(() => {}, undefined, at)

    if (reduced.value === 'reduce') {
      tl.fromTo(
        [...headings, ...texts, ...blocks],
        { autoAlpha: 0 },
        { autoAlpha: 1, duration: REVEAL_SPEC.still, ease: 'none' }
      )
      timeline = tl
      return
    }

    const cancelled = async () => {
      if (waitFrame) await waitFrame()
      return disposed
    }

    for (const h of headings) {
      if (await cancelled()) return
      const charPositions = measureCharPositions(h, '[data-reveal-whole]')
      splits.push(
        SplitText.create(h, {
          type: 'lines, words, chars',
          linesClass: 'reveal-line',
          wordsClass: 'reveal-word',
          charsClass: 'reveal-char',
          ignore: '[data-reveal-whole]',
          aria: 'none',
        })
      )
      applyKerningCompensation(Array.from(h.querySelectorAll<HTMLElement>('.reveal-char')), charPositions)
    }

    for (const t of texts) {
      if (await cancelled()) return
      splits.push(
        SplitText.create(t, {
          type: 'lines',
          mask: 'lines',
          linesClass: 'reveal-line',
          aria: 'none',
        })
      )
    }

    const glyphs = headings.flatMap((h) =>
      Array.from(h.querySelectorAll<HTMLElement>('.reveal-char, [data-reveal-whole]'))
    )
    const textLines = texts.map((t) => Array.from(t.querySelectorAll<HTMLElement>('.reveal-line')))
    const blockChildren = blocks.map((b) => Array.from(b.children) as HTMLElement[])

    const registerTrack = (
      el: HTMLElement,
      start: number,
      duration: number,
      opts: { ease: (u: number) => number; rise?: { yPercent: number; scaleY: number }; grow?: number; fades?: number }
    ) => {
      gsap.set(el, {
        transformOrigin: opts.rise ? '50% 0%' : '50% 50%',
        opacity: 0,
        ...(opts.rise ?? { scale: opts.grow }),
      })
      const mkSetter = (prop: string) => gsap.quickSetter(el, prop) as (val: number) => void
      tracks.push({
        start,
        duration,
        ...opts,
        set: {
          y: mkSetter('yPercent'),
          sx: mkSetter('scaleX'),
          sy: mkSetter('scaleY'),
          o: mkSetter('opacity'),
        },
        was: '',
        u: 0,
        f: 0,
        turned: 0,
        base: 0,
      })
    }

    const addGroup = (
      groups: HTMLElement[][],
      fromVars: gsap.TweenVars,
      toVars: gsap.TweenVars,
      timing: { duration: number; stagger: number; ease: string },
      offset: number
    ) => {
      let cursor = offset
      let maxEnd = offset
      for (const group of groups.filter((g) => g.length)) {
        tl.fromTo(
          group,
          fromVars,
          { ...toVars, duration: timing.duration, stagger: timing.stagger, ease: timing.ease },
          cursor
        ).fromTo(
          group,
          { opacity: 0 },
          { opacity: 1, duration: timing.duration * 1.1, stagger: timing.stagger, ease: timing.ease },
          cursor
        )
        const span = (group.length - 1) * timing.stagger + timing.duration
        maxEnd = Math.max(maxEnd, cursor + span)
        cursor += span * REVEAL_SPEC.follow
      }
      return maxEnd - offset
    }

    let cursor = 0
    if (await cancelled()) return

    if (options.scatter) {
      const { fade, follow, leads, room, grow } = REVEAL_SPEC.scatter
      let seedIdx = 0
      for (const h of headings) {
        const leadEl = h.querySelector<HTMLElement>('[data-reveal-lead]')
        const rest = Array.from(h.querySelectorAll<HTMLElement>('.reveal-char, [data-reveal-whole]')).filter(
          (el) => el !== leadEl
        )
        for (const el of rest) {
          const start = cursor + deterministicHash(seedIdx++) * (1 - fade)
          registerTrack(el, start, grow.duration, {
            ease: grow.ease,
            grow: grow.from,
            fades: fade / grow.duration,
          })
          markDuration(start + fade)
        }
        if (leadEl && rest.length) {
          const dx = rest[0]!.getBoundingClientRect().left - leadEl.getBoundingClientRect().left
          tl.fromTo(rest, { x: -dx }, { x: 0, duration: leads, ease: room }, cursor + 1)
          registerTrack(leadEl, cursor + 1 + leads * 0.65, leads * 0.55, {
            ease: grow.ease,
            grow: grow.arrow,
            fades: 0.4,
          })
        }
        cursor += follow + (leadEl ? leads : 0)
      }
    } else if (glyphs.length) {
      const { from, duration, stagger, ease, showed, lead } = REVEAL_SPEC.letters
      if (options.placed) {
        for (const el of glyphs) {
          const [start, end] = options.placed(el)
          registerTrack(el, start, end - start, { ease, rise: from })
        }
        markDuration(1)
        cursor = 1
      } else {
        for (const [idx, el] of glyphs.entries()) {
          registerTrack(el, cursor + idx * stagger, duration, { ease, rise: from })
        }
        markDuration(cursor + (glyphs.length - 1) * stagger + showed)
        cursor += ((glyphs.length - 1) * stagger + lead) * REVEAL_SPEC.overlap
      }
    }

    if (await cancelled()) return
    cursor += addGroup(textLines, REVEAL_SPEC.lines.from, { yPercent: 0 }, REVEAL_SPEC.lines, cursor) * REVEAL_SPEC.overlap
    addGroup(blockChildren, REVEAL_SPEC.blocks.from, { yPercent: 0 }, REVEAL_SPEC.lines, cursor)
    gsap.set([...headings, ...texts, ...blocks], { visibility: 'inherit' })
    timeline = tl
    reversing = false
    turnPeak = -1
  }

  const cleanupSplits = () => {
    timeline?.kill()
    timeline = null
    tracks = []
    for (const s of [...splits].reverse()) s.revert()
    splits.length = 0
  }

  let targetP = 0
  let springState = { x: 0, v: 0 }
  let initialized = false
  let tickerActive = false
  let reversing = false
  let turnPeak = -1
  let lastBackAt = -Infinity

  const isInstant = () => reduced.value === 'reduce' || !!options.scatter
  const { out: outCurve, fade: fadeBands } = REVEAL_SPEC.letters

  const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
  const bandStep = (x: number, [a, b]: [number, number]) => smoothstep((x - a) / (b - a))

  const evalCurve = (track: GlyphTrack, u: number) => {
    if (reversing) {
      return track.turned > 0 ? track.base * outCurve(Math.min(1, u / track.turned)) : 0
    }
    if (track.turned >= 1) return track.base
    return track.base + (1 - track.base) * track.ease(Math.max(0, (u - track.turned) / (1 - track.turned)))
  }

  const applyFrame = () => {
    const lagged = options.lags ? options.lags * Math.tanh(springState.x / options.lags) : springState.x
    const p = Math.min(introGate.at, targetP - lagged)
    timeline?.progress(Math.max(0, p))

    if (timeline && tracks.length) {
      const time = p * timeline.duration()
      if (reversing ? p < turnPeak : p > turnPeak) turnPeak = p
      const turned = (reversing ? p - turnPeak : turnPeak - p) > REVEAL_SPEC.turn
      if (turned) {
        reversing = !reversing
        turnPeak = p
      }
      for (const track of tracks) {
        if (turned) {
          track.turned = track.u
          track.base = track.f
        }
        const u = Math.min(1, Math.max(0, (time - track.start) / track.duration))
        const f = evalCurve(track, u)
        track.u = u
        track.f = f
        const alpha = track.rise
          ? bandStep(u, fadeBands.u) * bandStep(f, fadeBands.f)
          : smoothstep(u / (track.fades ?? 1))
        const key = `${f.toFixed(4)} ${alpha.toFixed(3)}`
        if (key !== track.was) {
          track.was = key
          track.set.o(Math.max(REVEAL_SPEC.faint, alpha))
          if (track.rise) {
            track.set.y(track.rise.yPercent * (1 - f))
            track.set.sy(1 + (track.rise.scaleY - 1) * (1 - f))
          } else {
            const scale = 1 + ((track.grow ?? 1) - 1) * (1 - f)
            track.set.sx(scale)
            track.set.sy(scale)
          }
        }
      }
    }

    if (rootRef.value) {
      rootRef.value.style.visibility = p > 0 ? 'visible' : 'hidden'
    }
  }

  const stepSpring = (_time: number, dtMs: number) => {
    const dt = Math.min(0.1, dtMs / 1000)
    if (performance.now() - lastBackAt < REVEAL_SPEC.back * 1000) {
      const decay = Math.exp(-REVEAL_SPEC.holds * dt)
      springState = {
        x: Math.max(0, springState.x + (springState.v * (1 - decay)) / REVEAL_SPEC.holds),
        v: springState.v * decay,
      }
    } else {
      springState = stepSpringSecondOrder(springState, 0, dt, options.lands ?? REVEAL_SPEC.lands)
    }
    if (springSettled(springState, 0)) {
      springState = { x: 0, v: 0 }
    }
    applyFrame()
    if (springState.x === 0 && springState.v === 0) {
      gsap.ticker.remove(stepSpring)
      tickerActive = false
    }
  }

  const onProgressChange = () => {
    const next = gsap.utils.clamp(0, 1, progressSource())
    if (initialized && !isInstant() && next > targetP) {
      springState = { x: springState.x + next - targetP, v: springState.v }
    }
    if (next < targetP) {
      lastBackAt = performance.now()
    }
    initialized = true
    targetP = next
    if (springState.x > targetP) {
      springState = { x: targetP, v: 0 }
    }
    if (!tickerActive) {
      tickerActive = true
      gsap.ticker.add(stepSpring)
    }
  }

  const checkResize = () => {
    const el = rootRef.value
    if (el && timeline && el.offsetWidth !== prevWidth) {
      prevWidth = el.offsetWidth
      cleanupSplits()
      build(el).then(applyFrame)
    }
  }

  const onSettleTimer = () => {
    settleTimer = undefined
    const left = settleAt - performance.now()
    if (left > 1) {
      settleTimer = setTimeout(onSettleTimer, left)
    } else {
      checkResize()
    }
  }

  watch(() => progressSource(), onProgressChange)

  onMounted(async () => {
    await Promise.race([
      document.fonts?.ready ?? Promise.resolve(),
      new Promise<void>((resolve) => setTimeout(resolve, REVEAL_SPEC.font * 1000)),
    ])
    await yieldTurn()
    const el = rootRef.value
    if (disposed || !el) return

    addScreenReaderClones(el)
    try {
      await build(el, yieldTurn)
      if (disposed) return
    } catch (err) {
      console.warn('The words could not be cut', err)
      cleanupSplits()
      gsap.set(el.querySelectorAll('[data-reveal]'), { visibility: 'inherit' })
      introGate.at = 1
      applyFrame()
      options.played?.()
      return
    }

    prevWidth = el.offsetWidth
    if (options.intro && timeline) {
      const startIntro = () => {
        introTween = gsap.to(introGate, {
          at: 1,
          duration: timeline!.duration() / REVEAL_SPEC.intro,
          ease: 'none',
          onUpdate: applyFrame,
          onComplete: () => options.played?.(),
        })
      }
      if (options.intro === true || options.intro()) {
        startIntro()
      } else {
        stopWatch = watch(options.intro, (ready) => {
          if (ready) {
            stopWatch?.()
            startIntro()
          }
        })
      }
    } else {
      options.played?.()
    }

    onProgressChange()
    observer = new ResizeObserver(() => {
      settleAt = performance.now() + REVEAL_SPEC.settle * 1000
      settleTimer ??= setTimeout(onSettleTimer, REVEAL_SPEC.settle * 1000)
    })
    observer.observe(el)
  })

  onBeforeUnmount(() => {
    disposed = true
    gsap.ticker.remove(stepSpring)
    stopWatch?.()
    introTween?.kill()
    clearTimeout(settleTimer)
    observer?.disconnect()
    cleanupSplits()
  })
}
