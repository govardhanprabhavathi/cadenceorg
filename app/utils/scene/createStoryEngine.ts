import * as THREE from 'three'
import MakerWorker from '~/workers/maker.worker?worker'
import { FOCAL_LEN, cardQuadCorners, clamp, type CardPose, type Vec3 } from '~/utils/story/math'
import {
  DEVICES_SPEC,
  computeAlivePhoneOffset,
  computeDevicesPose,
  computeDevicesWarp,
} from '~/utils/story/devices'
import { DISTORTION_SPEC, calmDistortionLook, evaluateDistortion } from '~/utils/story/distortion'
import { computeExportScene, exportLeaveAngle } from '~/utils/story/exportRing'
import {
  computeCustomizationCards,
  computePanelCut,
  interpolatePanelRest,
  type AgentsRects,
  type Rect,
} from '~/utils/story/customizationAndAgents'
import { blendHeroCardsToLibraryRow } from '~/utils/story/carousel'
import { createCategoriesEngine } from '~/utils/story/categories'
import { createPassageEngine } from '~/utils/story/passage'
import { IDLE_POINTER, ringRadii, type PointerSample } from '~/utils/story/heroSim'
import {
  AT_DEVICES,
  HERO_STAGE,
  agentsProgress,
  customizationProgress,
  devicesProgress,
  distortionProgress,
  exportProgress,
  linearBand,
  shortcutProgress,
} from '~/utils/story/timeline'
import { EMPTY_GRAPH, sortDepthGraph, type DepthGraph } from '~/utils/story/sort'
import { createHeroSim, heroCardSize } from '~/utils/story/heroSim'
import { aspectShape } from '~/utils/story/looks'
import { createCardsRenderer, packTextureArray, type TextureSlot } from './cardsRenderer'
import { createPostPass, isPostNoop } from './postPass'
import { createWakePass } from './wakePass'
import { createPhonesRenderer, type PhonesRenderPose } from './phonesRenderer'

const START_WARM_SEC = 1.1
const START_SEEN_TAU = 0.12
const PRISM_BASE = { carousel: 0.45, wall: 0.35 }
const easeOutCubic = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3
const isSoftwareRenderer = (name: string | null) =>
  !!name && /swiftshader|llvmpipe|softpipe|software|basic render driver|offscreen/i.test(name)

function getRendererString(gl: WebGL2RenderingContext): string | null {
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  return ext ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string | null) : null
}

const idleYield = () =>
  new Promise<void>((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 400 })
    else setTimeout(resolve, 30)
  })

export interface StoryFrameInput {
  progress: number
  wall: Rect | null
  over: number
  slide: number
  field: Rect | null
  pick?: number
  heights?: number
  panel?: Rect | null
  later?: Rect | null
  agents?: AgentsRects | null
  phone?: Rect | null
  stage?: Rect | null
  start?: Rect | null
  jelly?: { f: number; out: number }
}

export async function createStoryEngine(options: {
  canvas: HTMLCanvasElement
  pictures: string[]
  backs?: string[]
  count: number
  ground: string
  scrim?: string
  most?: number
  still: boolean
  hover: boolean
  finger: boolean
}) {
  const ctxOpts: WebGLContextAttributes = {
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: true,
  }
  const gl = options.canvas.getContext('webgl2', ctxOpts)
  if (!gl) throw new Error('No WebGL here')
  if (isSoftwareRenderer(getRendererString(gl))) {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    throw new Error('WebGL is drawn by the CPU here')
  }

  const renderer = new THREE.WebGLRenderer({ canvas: options.canvas, context: gl, ...ctxOpts })
  renderer.setClearColor(0, 0)
  renderer.autoClear = false

  let disposed = false
  const imgLoader = new THREE.ImageLoader()

  const loadSlot = async (url: string): Promise<TextureSlot> => {
    const img = await new Promise<HTMLImageElement>((resolve, reject) =>
      imgLoader.load(url, resolve, undefined, reject)
    )
    const tex = new THREE.Texture(img)
    tex.colorSpace = ''
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    const aspect = img.width / img.height
    const maxDim = Math.max(img.width, img.height)
    if (options.most && maxDim > options.most) {
      const s = options.most / maxDim
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * s)
      c.height = Math.round(img.height * s)
      const cx = c.getContext('2d')!
      cx.imageSmoothingQuality = 'high'
      cx.drawImage(img, 0, 0, c.width, c.height)
      tex.image = c as unknown as HTMLImageElement
    }
    tex.needsUpdate = true
    return { texture: tex, aspect }
  }

  const slots = await Promise.all(options.pictures.map(loadSlot))
  const backJobs = new Map<number, Promise<void>>()
  for (const url of options.backs ?? []) {
    const placeholder: TextureSlot = { texture: new THREE.Texture(), aspect: 1 }
    const idx = slots.push(placeholder) - 1
    backJobs.set(
      idx,
      loadSlot(url).then(
        (loaded) => {
          if (disposed) {
            loaded.texture.dispose()
            return
          }
          placeholder.texture.dispose()
          Object.assign(placeholder, loaded)
        },
        (err) => console.warn('A texture of the fifth screen could not be loaded', err)
      )
    )
  }

  let dpr = 1
  const aspects = slots.slice(0, options.pictures.length).map((s) => s.aspect)

  let worker: Worker | null = null
  try {
    worker = new MakerWorker()
  } catch {
    worker = null
  }

  const passageOpts = { aspects, count: options.count, still: options.still, fed: !!worker }
  const categoriesOpts = { aspects, still: options.still, fed: !!worker }
  const passage = createPassageEngine(passageOpts)
  const categories = createCategoriesEngine(categoriesOpts)
  let dispatchedCast = -1

  if (worker) {
    worker.onmessage = (ev: MessageEvent) => {
      const data = ev.data
      if (data.kind === 'passage') passage.feed(data)
      else for (const piece of data.pieces) categories.feed(data.cast, piece)
    }
    worker.onerror = () => {
      worker?.terminate()
      worker = null
      passageOpts.fed = false
      categoriesOpts.fed = false
      dispatchedCast = -1
    }
  }

  const postToWorker = (input: StoryFrameInput) => {
    const snap = passage.castInput
    if (!worker || !snap || passage.casts === dispatchedCast || !input.wall || !input.field) return
    dispatchedCast = passage.casts
    worker.postMessage({
      cast: passage.casts,
      frame: passage.frame,
      aspects,
      count: options.count,
      still: options.still,
      wall: input.wall,
      field: input.field,
      poses: snap.poses,
      slid: snap.slid,
    })
  }

  const groundRgb = [1, 3, 5].map((i) => Number.parseInt(options.ground.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ]
  const atlas = await packTextureArray(slots, () => new Promise((r) => setTimeout(r)))
  const cardsRenderer = createCardsRenderer(slots, groundRgb, atlas)
  const [scrimR, scrimG, scrimB, scrimA] = (options.scrim?.match(/[\d.]+/g) ?? ['0', '0', '0', '0']).map(Number) as [
    number,
    number,
    number,
    number,
  ]
  const postPass = createPostPass()
  const wakePass = options.still ? null : createWakePass(renderer)
  const cam = new THREE.PerspectiveCamera(50, 1, 10, FOCAL_LEN * 40)
  cam.position.set(0, 0, FOCAL_LEN)

  let mainRt: THREE.WebGLRenderTarget | null = null
  let heroElapsed = options.still ? START_WARM_SEC : 0
  let clearedIdle = false
  let calmDimK = 0
  let distortUniforms: ReturnType<typeof evaluateDistortion>['look'] | undefined
  let distortDimA = 0
  const phones = createPhonesRenderer(renderer)
  let warpUniforms = { k: 0, z: 1 }
  let activePhones: PhonesRenderPose | null = null
  let startSim: ReturnType<typeof createHeroSim> | null = null
  let startGraph: DepthGraph = EMPTY_GRAPH
  let startElapsed = 0
  let startBadge: { dy: number; seen: number } | null = null
  let startSeen: number | null = null
  const aliveAim = { time: 0, x: 0, y: 0 }
  let lastStillSig = ''
  let lastDt = 0
  const emptyTex = new THREE.Texture()

  const drawFrame = (
    pCards: CardPose[],
    cResult: ReturnType<typeof categories.step>
  ) => {
    if (!mainRt) return
    const { frame, progress } = passage
    const radii = ringRadii(frame)
    const landT = linearBand(progress, HERO_STAGE.land)
    const fullBox: Rect = { left: 0, top: 0, width: frame.width, height: frame.height }
    const toScissor = (r: Rect): [number, number, number, number] => [
      r.left * dpr,
      (frame.height - r.top - r.height) * dpr,
      (r.left + r.width) * dpr,
      (frame.height - r.top) * dpr,
    ]
    const clip = cResult
      ? {
          box: toScissor(cResult.cut),
          frame: toScissor(cResult.field),
          round: ((cResult as { round?: number }).round ?? 0) * dpr,
        }
      : {
          box: toScissor(passage.cut ?? fullBox),
          frame: toScissor(passage.box ?? fullBox),
        }

    const activeLens = cResult?.lens ?? passage.lensAt(progress)
    const lensDown = 1 - linearBand(progress, HERO_STAGE.lens)
    const ringGlow = easeOutCubic(heroElapsed / START_WARM_SEC)
    const heroFade = linearBand(progress, [HERO_STAGE.freeze[1], HERO_STAGE.carousel[0] + 0.1])
    const startAppear = startBadge
      ? easeOutCubic((options.still ? START_WARM_SEC : startElapsed) / START_WARM_SEC) * startBadge.seen
      : 0

    const postOpts = {
      width: mainRt.width,
      height: mainRt.height,
      R: radii.R * dpr,
      a: radii.a * dpr,
      appear: startBadge ? startAppear : ringGlow * lensDown,
      prism: startBadge ? startAppear : ringGlow * (1 - (1 - PRISM_BASE.carousel) * heroFade) * (1 - landT),
      edges: startBadge ? startBadge.seen : (1 - (1 - PRISM_BASE.wall) * landT) * (1 - calmDimK),
      pixel: dpr,
      distort: distortUniforms,
      warp: warpUniforms,
      dim: [scrimR / 255, scrimG / 255, scrimB / 255, distortDimA] as [number, number, number, number],
      ...(startBadge ? { centre: [mainRt.width / 2, (frame.height / 2 - startBadge.dy) * dpr] as [number, number] } : {}),
    }

    const wakeTex = wakePass?.live ? wakePass.texture : null
    const noop = isPostNoop(postOpts, wakeTex)
    let sourceTex = mainRt.texture

    if (activePhones && phones.ready) {
      sourceTex = phones.draw(mainRt, frame, activePhones)
      if (noop) {
        postPass.over(renderer, sourceTex, phones.box)
        return
      }
    } else {
      cardsRenderer.update(cResult?.cards ?? pCards, radii, { ...frame, ...activeLens }, clip, lastDt)
      if (noop) {
        postPass.ground(renderer)
        renderer.render(cardsRenderer.scene, cam)
        return
      }
      renderer.setRenderTarget(mainRt)
      renderer.clear()
      renderer.render(cardsRenderer.scene, cam)
    }

    postPass.draw(renderer, sourceTex, postOpts, wakeTex, wakePass ? [wakePass.nose[0] * dpr, wakePass.nose[1] * dpr] : [0, 0])
  }

  let prepareJob: Promise<void> | null = null

  return {
    world: passage.world,
    prepare(onProgress: (p: number) => void = () => {}) {
      prepareJob ??= (async () => {
        const scratchRt = mainRt ?? new THREE.WebGLRenderTarget(4, 4)
        const steps: Array<() => unknown> = [
          () => cardsRenderer.prepare(renderer, cam, scratchRt),
          ...slots.flatMap((slot, idx) =>
            cardsRenderer.onLayers(idx)
              ? []
              : [
                  async () => {
                    await backJobs.get(idx)
                    renderer.initTexture(slot.texture)
                  },
                ]
          ),
          ...Array.from({ length: phones.steps - phones.begun }, () => () => phones.step()),
          () => mainRt && phones.reserve(mainRt),
        ]
        for (const [idx, fn] of steps.entries()) {
          await idleYield()
          if (disposed) return
          await fn()
          onProgress((idx + 1) / steps.length)
        }
        if (scratchRt !== mainRt) scratchRt.dispose()
      })()
      return prepareJob
    },
    resize(w: number, h: number, nextDpr: number) {
      const size = { width: Math.max(1, w), height: Math.max(1, h) }
      dpr = nextDpr
      renderer.setPixelRatio(dpr)
      renderer.setSize(size.width, size.height, false)
      cam.fov = (2 * Math.atan(size.height / 2 / FOCAL_LEN) * 180) / Math.PI
      cam.aspect = size.width / size.height
      cam.updateProjectionMatrix()
      const buf = renderer.getDrawingBufferSize(new THREE.Vector2())
      mainRt?.dispose()
      mainRt = new THREE.WebGLRenderTarget(buf.x, buf.y, { depthBuffer: true })
      passage.resize(size)
      categories.resize({ left: 0, top: 0, ...size })
      startSim?.resize(size)
      startGraph = EMPTY_GRAPH
      lastStillSig = ''
    },
    frame(
      dt: number,
      pointer: PointerSample = IDLE_POINTER,
      input: StoryFrameInput = { progress: 0, wall: null, over: 0, slide: 0, field: null }
    ) {
      heroElapsed += dt
      lastDt = options.still ? 0 : dt
      const pCards = passage.step(dt, pointer, input)
      postToWorker(input)

      const fullBox: Rect = { left: 0, top: 0, width: passage.frame.width, height: passage.frame.height }
      const cResult = categories.step(
        dt,
        input.pick === undefined ? input : { ...input, pick: Math.min(input.pick, 7) },
        {
          cards: pCards,
          lens: passage.lensAt(passage.progress),
          ahead: passage.ahead,
          casts: passage.casts,
          made: passage.made,
        }
      )

      const hCoord = input.heights ?? 0
      const rowBlend = shortcutProgress(hCoord)
      if (cResult && rowBlend > 0) {
        cResult.cards = blendHeroCardsToLibraryRow(cResult.cards, cResult.lens, passage.frame, rowBlend)
        cResult.cut = fullBox
        cResult.field = fullBox
      }

      const custom = customizationProgress(hCoord)
      calmDimK = linearBand(custom.comes, [0, 0.3])
      const distP = distortionProgress(hCoord)
      const agentsP = agentsProgress(hCoord)
      distortUniforms = calmDistortionLook(evaluateDistortion(distP).look, agentsP)
      distortDimA = scrimA * linearBand(distP, DISTORTION_SPEC.dark) * (1 - linearBand(agentsP, DISTORTION_SPEC.lightens))

      if (cResult && custom.comes > 0 && input.panel) {
        const panelBox = interpolatePanelRest(input.panel, input.later ?? input.panel, custom.step, input.agents ?? undefined)
        cResult.cards = computeCustomizationCards(
          cResult.cards,
          passage.frame,
          panelBox,
          custom.comes,
          custom.step,
          input.agents ?? undefined
        )
        Object.assign(cResult, computePanelCut(passage.frame, panelBox, custom.comes, custom.step, input.agents ?? undefined))
      }

      if (hCoord >= AT_DEVICES) phones.load()

      const devP = devicesProgress(hCoord)
      warpUniforms = computeDevicesWarp(devP)
      const expP = exportProgress(hCoord)

      activePhones =
        devP >= DEVICES_SPEC.warp.cut && expP < 0.1 && input.phone
          ? computeDevicesPose(devP, passage.frame, input.phone)
          : null
      if (activePhones) activePhones.phones[0]!.turn += exportLeaveAngle(expP)

      if (!options.still) {
        aliveAim.time += dt
        const [nx, ny] =
          options.hover && pointer.active
            ? [(2 * pointer.x) / passage.frame.width - 1, 1 - (2 * pointer.y) / passage.frame.height]
            : [0, 0]
        const alpha = 1 - Math.exp(-dt * DEVICES_SPEC.alive.follow)
        aliveAim.x += (clamp(nx, -1, 1) - aliveAim.x) * alpha
        aliveAim.y += (clamp(ny, -1, 1) - aliveAim.y) * alpha
        if (activePhones) {
          const damp = 1 - clamp(expP / 0.1, 0, 1)
          const off = computeAlivePhoneOffset(devP, aliveAim.time, aliveAim)
          activePhones.phones[0]!.y += off.y * damp
          activePhones.phones[0]!.turn += off.turn * damp
          activePhones.phones[0]!.tilt += off.tilt * damp
        }
      }

      const expScene = cResult && input.stage ? computeExportScene(expP, input.stage, passage.frame, input.jelly) : null
      if (cResult && expScene) {
        cResult.cards = expScene.cards
        cResult.cut = expScene.cut
        cResult.field = expScene.cut
        Object.assign(cResult, { round: 0 })
      }

      const pView = passage.frame
      const sBox = input.start
      startBadge = null
      if (!(cResult && sBox && sBox.top < 1.5 * pView.height && sBox.top + sBox.height > -0.5 * pView.height)) {
        startSeen = null
      } else {
        if (!startSim) {
          startSim = createHeroSim({ frame: pView, aspects, count: options.count, backward: true })
          if (options.still) startSim.warm(14)
        }
        const avail = pView.height - sBox.height
        const targetSeen = clamp(1 - (sBox.top - avail) / pView.height, 0, 1)
        startSeen = startSeen === null ? targetSeen : startSeen + (targetSeen - startSeen) * (1 - Math.exp(-dt / START_SEEN_TAU))
        const dy = options.finger ? avail / 2 : sBox.top + sBox.height / 2 - pView.height / 2
        const showAlpha = linearBand(startSeen, [0.25, 1])
        if (!options.still) {
          startElapsed += dt
          startSim.step(dt, { ...pointer, y: pointer.y - dy })
        }
        const cardH = heroCardSize(pView)
        const sLens = { zoom: 1, shift: [0, dy] as [number, number] }
        const rawStart: CardPose[] = startSim.poses().map((raw) => {
          const base: CardPose = {
            key: raw.n,
            picture: raw.picture,
            at: [raw.x / raw.m, -raw.y / raw.m, FOCAL_LEN - FOCAL_LEN / raw.m] as Vec3,
            q: raw.q,
            size: cardH,
            bend: raw.bend,
            axis: raw.axis,
            flutter: raw.flutter,
            phase: raw.phase,
            corner: 0,
            clip: 0,
            haze: 0,
            shape: null,
            tube:
              raw.toward < 1
                ? {
                    along: raw.s,
                    heading: raw.angle,
                    roll: raw.roll,
                    size: cardH,
                    pushed: [raw.pushed[0] / raw.m, -raw.pushed[1] / raw.m] as [number, number],
                    toward: raw.toward,
                  }
                : null,
            lens: sLens,
            ...(showAlpha < 1 ? { shows: showAlpha } : {}),
          } as CardPose
          return base
        })
        const sSorted = sortDepthGraph(
          rawStart.map((c) => {
            const corners = cardQuadCorners(c, ...aspectShape(aspects[c.picture]!))
            return {
              key: c.key,
              corners,
              seen: corners.map((pt) => {
                const d = Math.max(1, FOCAL_LEN - pt[2])
                return [(FOCAL_LEN * pt[0]) / d, (-FOCAL_LEN * pt[1]) / d] as [number, number]
              }),
              depth: FOCAL_LEN - c.at[2],
            }
          }),
          [0, 0, FOCAL_LEN],
          startGraph
        )
        startGraph = sSorted.last
        cResult.cards = [...cResult.cards, ...sSorted.order.map((i) => rawStart[i]!)]
        startBadge = { dy, seen: startSeen }
      }

      wakePass?.step(dt, pointer, passage.frame)

      const { box, progress, frame: pFrame } = passage
      const visRect = cResult ? cResult.field : box
      if (progress >= 1 && visRect !== null && visRect.top + visRect.height <= 0 && !wakePass?.live && !startBadge) {
        if (!clearedIdle) drawFrame([], null)
        clearedIdle = true
        return
      }
      clearedIdle = false

      if (options.still) {
        const sig = `${progress}|${box?.top}|${box?.width}|${pFrame.width}|${pFrame.height}|${input.over}|${input.pick}|${input.field?.top}|${input.heights}`
        if (sig === lastStillSig && !cResult) return
        lastStillSig = sig
      }
      drawFrame(pCards, cResult)
    },
    dispose() {
      disposed = true
      worker?.terminate()
      mainRt?.dispose()
      cardsRenderer.dispose()
      postPass.dispose()
      phones.dispose()
      wakePass?.dispose()
      for (const s of slots) s.texture.dispose()
      emptyTex.dispose()
      renderer.dispose()
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    },
  }
}
