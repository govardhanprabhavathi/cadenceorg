import { ensureGsap } from '~/utils/gsapSetup'
import { drawLogoMark } from '~/utils/logoMarkCanvas'

export const LOADER_TIMINGS = {
  shares: { page: 0.35, scene: 0.15, ready: 0.5 },
  page: { by: 1.2, most: 0.9 },
  count: { least: 1.2, k: 6, slowest: 0.5 },
  longest: 8,
  latest: 20,
  hold: 0.2,
  digits: {
    duration: 0.45,
    ease: 'power3.out',
    stagger: 0.025,
    away: 135,
    stretch: 1.3,
  },
  side: 64,
  card: 0.1,
  flight: { at: 0.15, duration: 0.9, ease: 'power3.inOut' },
  hero: 0.6,
  nav: 0.8,
  still: 0.3,
}

const SPIN_DEG_PER_SEC = 15 / LOADER_TIMINGS.card

function smoothExitAngle(startDeg: number, speedDeg: number, duration: number): (u: number) => number {
  const totalSpin = speedDeg * duration
  const targetDeg = Math.ceil((startDeg + totalSpin / 3) / 15) * 15
  return (rawU: number) => {
    const u = Math.min(1, Math.max(0, rawU))
    return (
      startDeg +
      totalSpin * (u - 2 * u * u + u * u * u) +
      (targetDeg - startDeg) * (3 * u * u - 2 * u * u * u)
    )
  }
}

export const loaderState = reactive({
  state: 'done' as 'on' | 'going' | 'done',
  started: true,
  nav: true,
})

const loadShares = { page: 0, scene: 0, ready: 0 }

export function reportLoadShares(partial: Partial<typeof loadShares>) {
  for (const [k, v] of Object.entries(partial)) {
    const key = k as keyof typeof loadShares
    if (typeof v === 'number') {
      loadShares[key] = Math.max(loadShares[key], v)
    }
  }
}

let finishLoaderCb: (() => void) | null = null

export function forceFinishLoader() {
  finishLoaderCb?.()
}

export function startLoaderSequence() {
  if (!import.meta.client) return
  const rootEl = document.querySelector<HTMLElement>('.app-loader')
  const markEl = rootEl?.querySelector<HTMLElement>('.app-loader__mark')
  const canvasEl = rootEl?.querySelector<HTMLCanvasElement>('.app-loader__canvas')
  const countEl = rootEl?.querySelector<HTMLElement>('.app-loader__count')
  if (!rootEl || !markEl || !canvasEl || !countEl || loaderState.state !== 'done') return

  const { gsap } = ensureGsap()
  const docEl = document.documentElement
  const nuxtRoot = document.getElementById('__nuxt')
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  const ctx = canvasEl.getContext('2d')

  loaderState.state = 'on'
  loaderState.started = false
  loaderState.nav = false
  docEl.classList.add('is-loading')
  nuxtRoot?.setAttribute('inert', '')

  let fontsReady = !document.fonts
  document.fonts?.ready.then(() => {
    fontsReady = true
  })

  let progress = 0
  let shownText = '0'
  let rotationDeg = 0
  let markWidth = 0
  let countingDone = false
  let flying = false
  const activeTweens: Array<gsap.core.Tween | gsap.core.Timeline> = []

  const paintMark = (size: number) => {
    if (!ctx || !size) return
    const px = Math.round(size * Math.min(window.devicePixelRatio || 1, 3))
    if (canvasEl.width !== px) {
      canvasEl.width = canvasEl.height = px
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, px, px)
    ctx.setTransform(px / size, 0, 0, px / size, 0, 0)
    drawLogoMark(ctx, size, rotationDeg, 'light')
    markEl.classList.add('is-drawn')
  }

  const updateDigits = (text: string) => {
    if (text === shownText) return
    shownText = text
    while (countEl.children.length < text.length) {
      countEl.append(document.createElement('span'))
    }
    while (countEl.children.length > text.length) {
      countEl.lastElementChild?.remove()
    }
    ;[...countEl.children].forEach((child, idx) => {
      child.className = 'app-loader__digit'
      child.textContent = text[idx] ?? ''
    })
    rootEl.setAttribute('aria-valuenow', text)
  }

  const finish = () => {
    finishLoaderCb = null
    gsap.ticker.remove(onTick)
    ro.disconnect()
    for (const tw of activeTweens) tw.kill()
    docEl.classList.remove('is-loading', 'is-landing')
    nuxtRoot?.removeAttribute('inert')
    rootEl.remove()
    loaderState.state = 'done'
    loaderState.started = true
    loaderState.nav = true
  }
  finishLoaderCb = finish

  const flyToNavLogo = () => {
    const fromRect = markEl.getBoundingClientRect()
    const targetRect = () =>
      [...document.querySelectorAll('.app-nav__logo .logo-mark')]
        .map((el) => el.getBoundingClientRect())
        .find((r) => r.width > 0) ?? fromRect

    const angleAt = smoothExitAngle(rotationDeg, SPIN_DEG_PER_SEC, LOADER_TIMINGS.flight.duration)
    const easeFn = gsap.parseEase(LOADER_TIMINGS.flight.ease)
    const state = { u: 0 }

    const onUpdate = () => {
      const toRect = targetRect()
      const t = easeFn(state.u)
      const size = fromRect.width + (toRect.width - fromRect.width) * t
      rotationDeg = angleAt(state.u)
      markEl.style.transform = `translate(${(toRect.left - fromRect.left) * t}px, ${
        (toRect.top - fromRect.top) * t
      }px)`
      markEl.style.width = markEl.style.height = `${size}px`
      paintMark(size)
    }

    flying = true
    onUpdate()
    activeTweens.push(
      gsap.to(state, {
        u: 1,
        duration: LOADER_TIMINGS.flight.duration,
        ease: 'none',
        onUpdate,
        onComplete: finish,
      })
    )
  }

  const startFlight = () => {
    loaderState.state = 'going'
    docEl.classList.replace('is-loading', 'is-landing')
    nuxtRoot?.removeAttribute('inert')
    if (reduceMotion) {
      loaderState.started = loaderState.nav = true
      rootEl.classList.add('is-fading')
      activeTweens.push(gsap.delayedCall(LOADER_TIMINGS.still, finish))
      return
    }
    rootEl.classList.add('is-flying')
    flyToNavLogo()
    activeTweens.push(
      gsap.delayedCall(LOADER_TIMINGS.hero, () => {
        loaderState.started = true
      }),
      gsap.delayedCall(LOADER_TIMINGS.nav, () => {
        loaderState.nav = true
      })
    )
  }

  const startExitDigits = () => {
    countingDone = true
    const tl = gsap.timeline({ delay: LOADER_TIMINGS.hold })
    const { duration, ease, stagger, away, stretch } = LOADER_TIMINGS.digits
    if (!reduceMotion) {
      tl.to(
        [...countEl.children],
        {
          yPercent: -away,
          scaleY: stretch,
          transformOrigin: '50% 100%',
          force3D: false,
          duration,
          ease,
          stagger,
        },
        0
      )
    }
    tl.call(startFlight, [], reduceMotion ? 0 : LOADER_TIMINGS.flight.at)
    activeTweens.push(tl)
  }

  const onTick = (_time: number, deltaMs: number) => {
    const dt = Math.min(deltaMs, 100) / 1000
    if (!reduceMotion && !flying) {
      rotationDeg = (rotationDeg + SPIN_DEG_PER_SEC * dt) % 360
    }
    if (!countingDone) {
      const elapsed = performance.now() / 1000
      const target =
        elapsed > LOADER_TIMINGS.latest
          ? 1
          : elapsed > LOADER_TIMINGS.longest
          ? LOADER_TIMINGS.shares.page * 1 +
            LOADER_TIMINGS.shares.scene * loadShares.scene +
            LOADER_TIMINGS.shares.ready * 1
          : LOADER_TIMINGS.shares.page *
              (loadShares.page >= 1 && fontsReady
                ? 1
                : Math.min(
                    LOADER_TIMINGS.page.most,
                    1 - Math.exp(-Math.max(0, elapsed) / LOADER_TIMINGS.page.by)
                  )) +
            LOADER_TIMINGS.shares.scene * loadShares.scene +
            LOADER_TIMINGS.shares.ready * loadShares.ready

      const gap = target - progress
      if (gap > 0) {
        const speed = Math.min(
          1 / LOADER_TIMINGS.count.least,
          Math.max(LOADER_TIMINGS.count.slowest, LOADER_TIMINGS.count.k * gap)
        )
        progress = Math.min(target, progress + speed * dt)
      }
      updateDigits(String(Math.floor(progress * 100)))
      if (progress >= 1) startExitDigits()
    }
    if (!flying) paintMark(markWidth)
  }

  const ro = new ResizeObserver(([entry]) => {
    if (!flying && entry) markWidth = entry.contentRect.width
  })
  ro.observe(markEl)
  gsap.ticker.add(onTick)
}
