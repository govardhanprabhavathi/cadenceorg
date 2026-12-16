import {
  FOCAL_LEN,
  cardQuadCorners,
  cardRibbonOutline,
  clamp,
  lerp,
  lerpPose,
  quatNorm,
  quatRotate,
  quatSlerpLinear,
  type CardLens,
  type CardPose,
  type Quat,
  type Vec3,
} from './math'
import {
  CATEGORIES_TIMING,
  HERO_LAND_RANGE,
  HERO_STAGE,
  SECTION_LENGTHS,
  evaluateMainTimeline,
  linearBand,
} from './timeline'
import {
  EMPTY_GRAPH,
  compareRayDepth,
  convexIntersects,
  decodeDepthGraph,
  encodeDepthGraph,
  remapGraphKeys,
  sortDepthGraph,
  type DepthGraph,
  type DepthItem,
} from './sort'
import {
  decayAir,
  decodeAirMap,
  encodeAirMap,
  mergeCardAndAir,
  stepMotionAir,
  wrapAxis,
  type AirState,
} from './paper'
import {
  CATEGORY_PRESET_NAMES,
  PRESET_BUILDERS,
  WALL_CONF,
  aspectShape,
  baseFrameFromViewport,
  materializeBuffer,
  projectWallPoint,
  type LookPreset,
  type PresetCard,
} from './looks'
import type { Rect } from './customizationAndAgents'

const CAT_CONFIG = {
  over: {
    leaves: [CATEGORIES_TIMING.library[1], 0.6] as [number, number],
    speed: 1.6,
    takes: [0.25, 0.45] as [number, number],
    after: 0.006,
    done: 0.95,
    soft: 0.05,
    turns: { last: 0.1, from: [0.35, 0.72] as [number, number], to: 0.85 },
    away: [CATEGORIES_TIMING.library[1], 0.1] as [number, number],
    gathers: [0.39, 0.95] as [number, number],
    slows: 0.85,
    round: {
      faces: 0.6,
      ahead: 1.15,
      apart: 1.3,
      turns: [0.2, 0.95] as [number, number],
      ride: 0.5,
      out: 0.6,
      sinks: 0.5,
    },
    far: [CATEGORIES_TIMING.library[1], 0.45] as [number, number],
    comes: 0.25,
    near: [0.75, 0.97] as [number, number],
    open: [0, 0.4] as [number, number],
    close: [0.5, 1] as [number, number],
  },
  runs: 1.5,
  setsOff: 0.25,
  air: 0.45,
  felt: 0.53,
  lands: 0.8,
  goes: 0.4,
  change: {
    over: 0.5,
    takes: [0.7, 1] as [number, number],
    turns: [0.25, 0.9] as [number, number],
    lift: 0.15,
    steps: 200,
    budget: 2,
    place: 0.25,
    rise: [0.5, 0.95] as [number, number],
    longer: 1.25,
    pace: 1.3,
    twins: 3,
  },
  paper: {
    pace: 1,
    steps: 200,
    fade: 0.15,
  },
}

const EMPTY_AIR_MAP = new Map<number, AirState>()

const heptic01 = (x: number) => {
  const t = clamp(x, 0, 1)
  return t ** 4 * (35 - 84 * t + 70 * t * t - 20 * t ** 3)
}
const smoothRange = (v: number, [a, b]: readonly [number, number]) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t ** 3 * (t * (6 * t - 15) + 10)
}
const hermiteEaseOut = (t: number) => 1 - (10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5)
const hermiteVelWeight = (t: number) => t - 6 * t ** 3 + 8 * t ** 4 - 3 * t ** 5
const MAX_VEL_WEIGHT = Math.max(...Array.from({ length: 101 }, (_, i) => hermiteVelWeight(i / 100)))

const trapezoidRamp = (t: number, ramp = 0.25) => {
  const k = 1 / (1 - ramp)
  const cap = (u: number) => k * ramp * (u ** 3 - u ** 4 / 2)
  const x = clamp(t, 0, 1)
  return x < ramp ? cap(x / ramp) : x > 1 - ramp ? 1 - cap((1 - x) / ramp) : k * (x - ramp / 2)
}

const scaleDrum = (drum: CardPose['drum'], factor: number) =>
  drum && {
    ...drum,
    middle: drum.middle * factor,
    flat: drum.flat * factor,
    radius: drum.radius * factor,
  }

const toSceneCard = (c: PresetCard, clip: number, lens: CardLens): CardPose => ({
  key: c.key,
  picture: c.picture,
  at: c.at,
  q: c.q,
  size: c.size,
  bend: c.bend ?? 0,
  axis: 0,
  flutter: 0,
  phase: 0,
  corner: 0,
  clip,
  haze: c.haze,
  shape: c.shape,
  tube: null,
  lens,
  drum: c.drum && { ...c.drum, weight: 1 },
  ...(c.shows === undefined ? {} : { shows: c.shows }),
})

interface FlightSpec {
  key: number
  twin?: number
  from: CardPose
  sets?: number
  seenBy: CardLens
  velocity: Vec3
  to: number | CardPose
  a: number
  b: number
  sinks?: boolean
  comes?: boolean
  rank?: number
  turns?: number
  round?: boolean
  slides?: number
  order?: number
  far?: boolean
  sign?: number
  turn?: [number, number]
  lift?: number
  behind?: number
  cut?: number
  fades?: number
}

interface SwapPlan {
  into: number
  flights: FlightSpec[]
  from: Rect
  to: Rect
  orders: Array<DepthGraph | Float64Array>
  rises: Set<number>
}

interface WayPlan {
  flights: FlightSpec[]
  wall: Rect
  behind: number
  ahead: number
  rises: Map<number, [number, number]>
  gathers: [number, number]
}

export function createCategoriesEngine(opts: { aspects: number[]; still?: boolean; fed?: boolean; budget?: number }) {
  let fieldRect: Rect = { left: 0, top: 0, width: 1, height: 1 }
  let field: Rect | null = null
  let built: { looks: LookPreset[]; zoom: number; width: number; height: number } | null = null
  let activeLook = 0
  let clockT = 0
  let prevOver = 0
  let way: WayPlan | null = null
  const swaps = new Map<number, SwapPlan>()
  const rests = new Map<number, Array<DepthGraph | Float64Array>>()
  const paperSegments = new Map<number, { from: number; to: number; rests: number; steps: Array<Map<number, AirState> | Float64Array>; done: boolean }>()
  let wayOrders: Array<DepthGraph | Float64Array> = []
  let aheadFn: ((u: number) => { cards: CardPose[]; lens: CardLens }) | null = null
  let castGen = -1
  let fedByWorker = false
  let prevPaperSeg: unknown = null
  let fadeAt: number | null = null
  let wallBox: Rect | null = null

  const heroEndU = HERO_STAGE.scroll + SECTION_LENGTHS.stays
  const overEndU = heroEndU + CATEGORIES_TIMING.library[1] * SECTION_LENGTHS.over

  const clearPlans = () => {
    swaps.clear()
    rests.clear()
    paperSegments.clear()
    wayOrders = []
  }

  let cacheCards = new Map<number, CardPose>()
  const bonds = new Map<number, { wall: number; picture: number }>()
  let depthGraph: DepthGraph = EMPTY_GRAPH

  const shapeOf = (c: { shape: [number, number] | null; picture: number }) => c.shape ?? aspectShape(opts.aspects[c.picture]!)

  const applyBonds = (look: LookPreset) => (card: PresetCard): PresetCard => {
    const b = bonds.get(card.key)
    if (b) return { ...card, picture: b.picture }
    if (!look.laid) return card
    const shiftIfMatch = (match: boolean) =>
      match ? { ...card, picture: (card.picture + 1) % opts.aspects.length } : card
    for (let off = 1; off < 64; off++) {
      const prev = bonds.get(card.key - off)
      if (prev) return shiftIfMatch(look.laid(card.key - off + 1) === prev.picture)
      const next = bonds.get(card.key + off)
      if (next) return shiftIfMatch(look.laid(card.key + off - 1) === next.picture)
    }
    return card
  }

  const livesWithBonds = (look: LookPreset, t: number) => look.lives(t).map(applyBonds(look))
  const countCache = new WeakMap<LookPreset, number>()
  const baseCountOf = (look: LookPreset) => {
    if (!countCache.has(look)) countCache.set(look, look.lives(0).length)
    return countCache.get(look)!
  }
  const lifeWithBond = (look: LookPreset, key: number, t: number) => {
    const c = look.life(key, t)
    return c && applyBonds(look)(c)
  }

  const gatherTime = (look: LookPreset, u: number, range = way?.gathers ?? CAT_CONFIG.over.gathers): number => {
    if (!look.round || opts.still) return 0
    const count = baseCountOf(look)
    const [a, b] = range
    const slows = CAT_CONFIG.over.slows
    const speed = CAT_CONFIG.runs * (SECTION_LENGTHS.over / SECTION_LENGTHS.each)
    const rampTail = (x: number) => {
      const s = clamp((x - slows) / (1 - slows), 0, 1)
      return (1 - slows) * (s ** 3 - s ** 4 / 2)
    }
    const tailArea = rampTail(b) - rampTail(a)
    const baseSpeed = ((look.round * (count - 1)) / count - speed * tailArea) / (b - a - tailArea)
    return baseSpeed * u + (speed - baseSpeed) * rampTail(u)
  }

  const lookTimeAt = (idx: number, pickCoord: number): number => {
    const look = built!.looks[idx]!
    let firstSame = idx
    while (firstSame > 0 && CATEGORY_PRESET_NAMES[firstSame - 1] === CATEGORY_PRESET_NAMES[idx]) firstSame--
    const waits = firstSame > 0 && !!look.waits
    const base = (look.start ?? 0) + (firstSame === 0 ? gatherTime(look, 1) : 0)
    if (look.step !== undefined) {
      const local = pickCoord - firstSame
      const stepIdx = Math.max(0, Math.floor(local))
      const waitT = stepIdx || !waits ? 0 : CAT_CONFIG.change.over
      return base + (opts.still ? 0 : look.step * (stepIdx + smoothRange((local - stepIdx - waitT) / (1 - waitT), [0, 1])))
    }
    const elapsed = Math.max(0, pickCoord - (waits ? firstSame + CAT_CONFIG.change.over : firstSame))
    const ramp = CAT_CONFIG.setsOff
    const t = !waits || look.soft ? elapsed : elapsed < ramp ? ramp * ((elapsed / ramp) ** 3 - (elapsed / ramp) ** 4 / 2) : elapsed - ramp / 2
    return base + (opts.still ? 0 : (look.pace ?? CAT_CONFIG.runs) * t)
  }

  const project = (lens: CardLens, [x, y, z]: Vec3): [number, number, number] => {
    const d = Math.max(1, FOCAL_LEN - z)
    return [fieldRect.width / 2 + lens.shift[0] + (lens.zoom * FOCAL_LEN * x) / d, fieldRect.height / 2 + lens.shift[1] - (lens.zoom * FOCAL_LEN * y) / d, lens.zoom / d]
  }
  const unproject = (lens: CardLens, [sx, sy, m]: [number, number, number]): Vec3 => {
    const d = lens.zoom / Math.max(1e-9, m)
    const k = d / lens.zoom / FOCAL_LEN
    return [(sx - fieldRect.width / 2 - lens.shift[0]) * k, -(sy - fieldRect.height / 2 - lens.shift[1]) * k, FOCAL_LEN - d]
  }
  const projectVel = (lens: CardLens, [x, y, z]: Vec3, [vx, vy, vz]: Vec3): Vec3 => {
    const d = Math.max(1, FOCAL_LEN - z)
    const k = (lens.zoom * FOCAL_LEN) / (d * d)
    return [k * (vx * d + x * vz), -k * (vy * d + y * vz), (lens.zoom * vz) / (d * d)]
  }

  const screenBoxOf = (lens: CardLens, card: CardPose): [number, number, number, number] => {
    const pts = cardQuadCorners(card, ...shapeOf(card)).map((pt) => project(card.lens ?? lens, pt))
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  }
  const boxHitsRect = (box: [number, number, number, number], r: Rect) =>
    box[2] > r.left && box[0] < r.left + r.width && box[3] > r.top && box[1] < r.top + r.height
  const lensForRect = (r: Rect, zoom: number): CardLens => ({
    zoom,
    shift: [r.left + r.width / 2 - fieldRect.width / 2, r.top + r.height / 2 - fieldRect.height / 2],
  })
  const fullView = (): Rect => ({ left: 0, top: 0, width: fieldRect.width, height: fieldRect.height })
  const expandRect = (r: Rect, pad: number): Rect => ({
    left: r.left - pad,
    top: r.top - pad,
    width: r.width + 2 * pad,
    height: r.height + 2 * pad,
  })
  const clipRect = (a: Rect, b: Rect): Rect => {
    const left = Math.max(a.left, b.left)
    const top = Math.max(a.top, b.top)
    return {
      left,
      top,
      width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left),
      height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top),
    }
  }
  const unionRect = (a: Rect, b: Rect): Rect => {
    const left = Math.min(a.left, b.left)
    const top = Math.min(a.top, b.top)
    return {
      left,
      top,
      width: Math.max(a.left + a.width, b.left + b.width) - left,
      height: Math.max(a.top + a.height, b.top + b.height) - top,
    }
  }
  const lerpCut = (u: number, a: Rect, b: Rect): Rect => ({
    left: lerp(a.left, b.left, u),
    top: lerp(a.top, b.top, u),
    width: lerp(a.left + a.width, b.left + b.width, u) - lerp(a.left, b.left, u),
    height: lerp(a.top + a.height, b.top + b.height, u) - lerp(a.top, b.top, u),
  })

  const ensureLooks = (r: Rect) => {
    if (built && Math.abs(built.width - r.width) < 0.5 && Math.abs(built.height - r.height) < 0.5) return
    const { base, zoom } = baseFrameFromViewport(r.width, r.height)
    const looks: LookPreset[] = []
    for (const [i, name] of CATEGORY_PRESET_NAMES.entries()) {
      looks.push(i && CATEGORY_PRESET_NAMES[i - 1] === name ? looks[i - 1]! : PRESET_BUILDERS[name]({ aspects: opts.aspects, base }))
    }
    built = { looks, zoom, width: r.width, height: r.height }
    way = null
    clearPlans()
    bonds.clear()
  }

  const pushOffscreen = (lens: CardLens, card: CardPose): CardPose => {
    const [sx, sy, m] = project(lens, card.at)
    const margin = card.size * FOCAL_LEN * m + 24
    const [, dx, dy] = [
      [sx, -margin - sx, 0] as [number, number, number],
      [fieldRect.width - sx, fieldRect.width + margin - sx, 0] as [number, number, number],
      [sy, 0, -margin - sy] as [number, number, number],
      [fieldRect.height - sy, 0, fieldRect.height + margin - sy] as [number, number, number],
    ].sort((a, b) => a[0] - b[0])[0]!
    return { ...card, at: unproject(lens, [sx + dx, sy + dy, m]) }
  }

  const shrinkToFit = (
    lens: CardLens,
    host: CardPose,
    relPts: Vec3[],
    center: [number, number]
  ) => {
    const hLens = host.lens ?? lens
    const hostPoly = cardRibbonOutline(host, ...shapeOf(host), 8).map((pt) => {
      const [sx, sy] = project(hLens, pt)
      return [sx, sy] as [number, number]
    })
    const hx = hostPoly.reduce((s, p) => s + p[0], 0) / hostPoly.length
    const hy = hostPoly.reduce((s, p) => s + p[1], 0) / hostPoly.length
    const shrunk = hostPoly.map(([x, y]) => [hx + 0.95 * (x - hx), hy + 0.95 * (y - hy)] as [number, number])
    const inside = ([px, py]: [number, number]) => {
      const signs = shrunk.map(([ax, ay], i) => {
        const [bx, by] = shrunk[(i + 1) % shrunk.length]!
        return (bx - ax) * (py - ay) - (by - ay) * (px - ax)
      })
      return signs.every((s) => s >= 0) || signs.every((s) => s <= 0)
    }
    const midAt = (u: number): [number, number] => [hx + (center[0] - hx) * u, hy + (center[1] - hy) * u]
    const ok = (u: number, k = 1) => relPts.every(([rx, ry]) => inside([midAt(u)[0] + k * rx, midAt(u)[1] + k * ry]))
    const maxOf = (pred: (val: number) => boolean) => {
      if (pred(1)) return 1
      let lo = 0
      let hi = 1
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2
        if (pred(mid)) lo = mid
        else hi = mid
      }
      return lo
    }
    const k = maxOf((s) => ok(0, s))
    return { at: midAt(maxOf((u) => ok(u, k))), k }
  }

  const projectItem = (card: CardPose, refLens: CardLens) => {
    const lens = card.lens ?? refLens
    const pts = cardQuadCorners(card, ...shapeOf(card)).map((p) => (lens === refLens ? p : unproject(refLens, project(lens, p))))
    const atProj = card.lens === undefined || card.lens === refLens ? card.at : unproject(refLens, project(lens, card.at))
    return {
      corners: pts,
      seen: pts.map(([x, y, z]) => {
        const d = Math.max(1, FOCAL_LEN - z)
        return [(FOCAL_LEN * x) / d, (-FOCAL_LEN * y) / d] as [number, number]
      }),
      depth: FOCAL_LEN - atProj[2],
    }
  }

  const sortSceneItems = (
    items: Array<{
      card: CardPose
      goal: CardPose
      twin?: number
      free?: boolean
      under?: number
      layer?: number
      goes?: number
      sinks?: boolean
      rises?: boolean
      sets?: number
    }>,
    lens: CardLens,
    prev: DepthGraph,
    ignoreCoplanar = false
  ) => {
    const alias = new Map<number, number>()
    for (const { card, twin } of items) {
      if (twin !== undefined && !prev.ranks.has(card.key) && prev.ranks.has(twin)) alias.set(twin, card.key)
    }
    const dItems: DepthItem[] = items.map((it) => ({
      key: it.card.key,
      ...projectItem(it.card, lens),
      layer: it.layer,
      sets: it.sets,
      goal: { ...projectItem(it.goal, lens), layer: it.goes },
      under: it.under,
      sinks: it.sinks,
      rises: it.rises,
      haze: it.card.haze,
    }))
    const mapped = remapGraphKeys(prev, alias)
    const freeKeys = new Set(items.filter((x) => x.free).map((x) => x.card.key))
    const graph = freeKeys.size
      ? {
          ranks: mapped.ranks,
          shares: new Map([...mapped.shares].filter(([k]) => !k.split(':').some((id) => freeKeys.has(Number(id))))),
          met: mapped.met,
        }
      : mapped
    return sortDepthGraph(dItems, [0, 0, FOCAL_LEN], graph, ignoreCoplanar)
  }

  const buildSwap = (idx: number, lens: CardLens): SwapPlan => {
    const [fromLook, toLook] = [built!.looks[idx - 1]!, built!.looks[idx]!]
    const ch = CAT_CONFIG.change
    const tFrom = lookTimeAt(idx - 1, idx)
    const tTo = lookTimeAt(idx, idx + ch.over)
    const [fromR, toR] = [fromLook, toLook].map((l) => (l.framed ? field! : fullView())) as [Rect, Rect]
    const grabR = fromLook.framed ? expandRect(fromR, Math.max(fromR.width, fromR.height) / 2) : fromR

    const rawFrom = livesWithBonds(fromLook, tFrom).filter((c) => c.size > 0 && boxHitsRect(screenBoxOf(lens, toSceneCard(c, fromLook.framed ? 2 : 0, lens)), grabR))
    const fromCards = rawFrom.map((c) => toSceneCard(c, fromLook.framed ? 2 : 0, lens))
    const toCards = toLook.lives(tTo).filter((c) => c.size > 0 && boxHitsRect(screenBoxOf(lens, toSceneCard(c, 0, lens)), toR))

    const overlapFrac = (c: CardPose, r: Rect) => {
      const [x0, y0, x1, y1] = screenBoxOf(lens, c)
      const ox = Math.min(x1, r.left + r.width) - Math.max(x0, r.left)
      const oy = Math.min(y1, r.top + r.height) - Math.max(y0, r.top)
      return (Math.max(0, ox) * Math.max(0, oy)) / Math.max(1e-9, (x1 - x0) * (y1 - y0))
    }
    const polyArea = (c: PresetCard | CardPose) => {
      const pts = cardQuadCorners(c, ...shapeOf(c)).map((p) => project(lens, p))
      return Math.abs(
        pts.reduce((s, a, i) => {
          const b = pts[(i + 1) % pts.length]!
          return s + a[0] * b[1] - b[0] * a[1]
        }, 0) / 2
      )
    }
    const faceFill = (c: CardPose) =>
      c.drum ? polyArea(c) / Math.max(1e-9, polyArea({ ...c, drum: undefined, q: [0, 0, 0, 1] })) : 1

    const visScore = (c: PresetCard) => overlapFrac(toSceneCard(c, 0, lens), toR) * faceFill(toSceneCard(c, 0, lens))
    const isSparse = (c: PresetCard) => visScore(c) < ch.place
    const risesList = toCards.filter((c) => !isSparse(c) && toLook.rises?.(c))
    const flyTargets = toCards.filter((c) => !isSparse(c) && !toLook.rises?.(c))
    const comesList = toCards.filter(isSparse)

    const eps = 0.001
    const velOf = (c: CardPose): Vec3 => {
      const nxt = opts.still || fromLook.step !== undefined ? null : lifeWithBond(fromLook, c.key, tFrom + eps)
      return nxt ? ([0, 1, 2].map((k) => ((nxt.at[k]! - c.at[k]!) / eps) * CAT_CONFIG.runs * ch.over) as Vec3) : [0, 0, 0]
    }
    const dist2D = (a: Vec3, b: Vec3) => {
      const pa = project(lens, a)
      const pb = project(lens, b)
      return Math.hypot(pa[0] - pb[0], pa[1] - pb[1])
    }

    const visFrom = fromCards.map((c) => overlapFrac(c, fromR) * faceFill(c))
    const maxVis = Math.max(0, ...visFrom)
    const eligible = visFrom.map((v) => v >= Math.min(ch.place, maxVis))
    const maxUse = Math.ceil(flyTargets.length / Math.max(1, eligible.filter(Boolean).length))
    const matchFrom = flyTargets.map(() => -1)
    const usedFrom = fromCards.map(() => 0)

    const sameTarget = flyTargets.map((t, i) =>
      flyTargets.flatMap((o, j) => (j !== i && dist2D(t.at, o.at) <= 1 ? [j] : []))
    )
    const hasDup = (tIdx: number, pic: number) =>
      sameTarget[tIdx]!.some((o) => matchFrom[o]! >= 0 && fromCards[matchFrom[o]!]!.picture === pic)

    const pairs = flyTargets
      .flatMap((_, tIdx) =>
        fromCards.flatMap((__, fIdx) =>
          eligible[fIdx] ? [{ p: tIdx, i: fIdx, reach: dist2D(fromCards[fIdx]!.at, flyTargets[tIdx]!.at) }] : []
        )
      )
      .sort((a, b) => a.reach - b.reach)

    const prevGraph = fromLook.keeps
      ? materializeBuffer(rests.get(idx - 1) ?? [], getRestSteps(idx - 1), decodeDepthGraph)
      : undefined
    const prevRank = (i: number) => prevGraph?.ranks.get(rawFrom[i]!.key)
    const depthMetric = (i: number) =>
      prevRank(i) ?? ((rawFrom[i] as unknown as { layer?: number }).layer ?? fromCards[i]!.size * project(lens, fromCards[i]!.at)[2])

    const aheadList = toLook.step === undefined ? [] : toLook.lives(tTo + 2 * toLook.step).filter((c) => !toCards.some((x) => x.key === c.key))
    const maxLayer = Math.max(-Infinity, ...flyTargets.map((c) => (c as unknown as { layer?: number }).layer ?? 0))
    const twinPicts = new Set(
      aheadList.filter((c) => Math.abs(((c as unknown as { layer?: number }).layer ?? 0) - maxLayer) < ch.twins).map((c) => c.picture)
    )
    const conflicts = (tIdx: number, pic: number) => hasDup(tIdx, pic) || (sameTarget[tIdx]!.length > 0 && twinPicts.has(pic))

    const fromProj = fromCards.map((c) => ({ key: c.key, ...projectItem(c, lens) }))
    const fromInFront = (a: number, b: number) =>
      convexIntersects(fromProj[a]!.seen, fromProj[b]!.seen) &&
      (prevRank(a) !== undefined && prevRank(b) !== undefined
        ? prevRank(a)! > prevRank(b)!
        : ((rawFrom[a] as unknown as { layer?: number }).layer !== undefined &&
          (rawFrom[b] as unknown as { layer?: number }).layer !== undefined
          ? (rawFrom[a] as unknown as { layer?: number }).layer! > (rawFrom[b] as unknown as { layer?: number }).layer!
          : compareRayDepth(fromProj[a]!, fromProj[b]!, [0, 0, 1000]) === 1))
    const isCovered = (i: number) => fromCards.some((_, j) => j !== i && fromInFront(j, i))

    for (const pass of [0, 1, 2]) {
      for (const pair of pairs) {
        if (
          matchFrom[pair.p] === -1 &&
          usedFrom[pair.i]! < maxUse &&
          (pass === 2 || (!conflicts(pair.p, fromCards[pair.i]!.picture) && (pass === 1 || !isCovered(pair.i))))
        ) {
          matchFrom[pair.p] = pair.i
          usedFrom[pair.i]!++
        }
      }
    }

    for (let it = 0, sw = true; sw && it < 20; it++) {
      sw = false
      for (let i = 0; i < flyTargets.length; i++) {
        for (let j = i + 1; j < flyTargets.length; j++) {
          const [fi, fj] = [matchFrom[i]!, matchFrom[j]!]
          if (
            fi !== fj &&
            fi >= 0 &&
            fj >= 0 &&
            Math.max(dist2D(fromCards[fj]!.at, flyTargets[i]!.at), dist2D(fromCards[fi]!.at, flyTargets[j]!.at)) <
              Math.max(dist2D(fromCards[fi]!.at, flyTargets[i]!.at), dist2D(fromCards[fj]!.at, flyTargets[j]!.at)) - 1e-6
          ) {
            ;[matchFrom[i], matchFrom[j]] = [fj, fi]
            sw = true
          }
        }
      }
    }

    const maxReach = Math.max(0, ...flyTargets.map((t, i) => (matchFrom[i]! < 0 ? 0 : dist2D(fromCards[matchFrom[i]!]!.at, t.at))))
    const withinReach = (cand: number, cur: number) =>
      flyTargets.every((t, i) => matchFrom[i] !== cur || dist2D(fromCards[cand]!.at, t.at) <= ch.longer * maxReach)
    for (let it = 0, chg = true; chg && it < fromCards.length; it++) {
      chg = false
      for (let i = 0; i < fromCards.length; i++) {
        if (!usedFrom[i]) continue
        const pick = fromCards.findIndex(
          (_, j) => eligible[j] && !usedFrom[j] && fromInFront(j, i) && withinReach(j, i) && !flyTargets.some((__, p) => matchFrom[p] === i && conflicts(p, fromCards[j]!.picture))
        )
        const cand = pick >= 0 ? pick : fromCards.findIndex((_, j) => eligible[j] && !usedFrom[j] && fromInFront(j, i) && withinReach(j, i))
        if (cand >= 0) {
          for (let p = 0; p < flyTargets.length; p++) if (matchFrom[p] === i) matchFrom[p] = cand
          ;[usedFrom[cand], usedFrom[i]] = [usedFrom[i]!, 0]
          chg = true
        }
      }
    }

    const toProj = flyTargets.map((t) => ({ key: t.key, ...projectItem(toSceneCard(t, 0, lens), lens) }))
    const stacksClose = (i: number, j: number, fi: number, fj: number) =>
      dist2D(flyTargets[i]!.at, flyTargets[j]!.at) <= 1 ||
      (dist2D(fromCards[fi]!.at, fromCards[fj]!.at) <= 1 && convexIntersects(toProj[i]!.seen, toProj[j]!.seen))
    for (let it = 0, sw = true; sw && it < flyTargets.length; it++) {
      sw = false
      for (let i = 0; i < flyTargets.length; i++) {
        for (let j = 0; j < flyTargets.length; j++) {
          const [fi, fj] = [matchFrom[i]!, matchFrom[j]!]
          if (
            fi >= 0 &&
            fj >= 0 &&
            fi !== fj &&
            stacksClose(i, j, fi, fj) &&
            ((flyTargets[i] as unknown as { layer?: number }).layer ?? 0) > ((flyTargets[j] as unknown as { layer?: number }).layer ?? 0) &&
            depthMetric(fi) < depthMetric(fj)
          ) {
            ;[matchFrom[i], matchFrom[j]] = [fj, fi]
            sw = true
          }
        }
      }
    }

    const nearestTo = flyTargets.map((t, i) =>
      flyTargets
        .map((o, j) => ({ q: j, d: j === i ? Infinity : dist2D(t.at, o.at) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 2)
        .map((x) => x.q)
    )
    const toAbove = (a: number, b: number) => {
      if (!convexIntersects(toProj[a]!.seen, toProj[b]!.seen)) return false
      const dir = compareRayDepth(toProj[a]!, toProj[b]!, [0, 0, FOCAL_LEN])
      return (
        dir === 1 ||
        (dir === 0 && ((flyTargets[a] as unknown as { layer?: number }).layer ?? 0) > ((flyTargets[b] as unknown as { layer?: number }).layer ?? 0))
      )
    }

    const outPicts = flyTargets.map(() => -1)
    const pictCounts = opts.aspects.map(() => 0)
    const keepIdx = new Set<number>()
    const topTargetOf = new Map<number, number>()
    for (const [fIdx, fCard] of fromCards.entries()) {
      const users = flyTargets
        .map((_, p) => p)
        .filter((p) => matchFrom[p] === fIdx)
        .sort((a, b) => dist2D(fromCards[fIdx]!.at, flyTargets[a]!.at) - dist2D(fromCards[fIdx]!.at, flyTargets[b]!.at))
      const top = users.find((p) => !users.some((o) => o !== p && toAbove(o, p))) ?? users[0]
      if (top !== undefined) {
        topTargetOf.set(fIdx, top)
        keepIdx.add(top)
        outPicts[top] = fCard.picture
        pictCounts[fCard.picture]!++
      }
    }
    for (let i = 0; i < flyTargets.length; i++) {
      if (keepIdx.has(i) || matchFrom[i] === -1) continue
      const avoid = [...nearestTo[i]!.map((nb) => outPicts[nb]!), fromCards[matchFrom[i]!]!.picture]
      const pic = opts.aspects
        .map((_, p) => p)
        .sort((a, b) => Number(avoid.includes(a)) - Number(avoid.includes(b)) || pictCounts[a]! - pictCounts[b]! || a - b)[0]!
      outPicts[i] = pic
      pictCounts[pic]!++
    }

    const diag = Math.hypot(fieldRect.width, fieldRect.height)
    const laneH = ch.over * SECTION_LENGTHS.each * fieldRect.height
    const durByDist = (d: number) => lerp(ch.takes[0], ch.takes[1], clamp(d / diag, 0, 1))
    const durFor = (d: number) => clamp(Math.max(durByDist(d), d / (ch.pace * laneH)), ch.takes[0], ch.takes[1])
    const effDist = (pIdx: number, fIdx: number) => {
      const v = projectVel(lens, fromCards[fIdx]!.at, velOf(fromCards[fIdx]!))
      const [pa, pb] = [project(lens, fromCards[fIdx]!.at), project(lens, flyTargets[pIdx]!.at)]
      const reach = dist2D(fromCards[fIdx]!.at, flyTargets[pIdx]!.at)
      const projV = (v[0] * (pb[0] - pa[0]) + v[1] * (pb[1] - pa[1])) / Math.max(1e-9, reach)
      return reach + 2 * MAX_VEL_WEIGHT * durFor(reach) * Math.max(0, -projV)
    }
    const flightEnd = (pIdx: number, fIdx: number) =>
      clamp(Math.max(durByDist(dist2D(fromCards[fIdx]!.at, flyTargets[pIdx]!.at)), effDist(pIdx, fIdx) / (ch.pace * laneH)), ch.takes[0], ch.takes[1])
    const qSign = (a: CardPose, b: PresetCard) => (a.q.reduce((s, v, k) => s + v * b.q[k]!, 0) < 0 ? -1 : 1)

    const flights: FlightSpec[] = []
    for (const [tIdx, tgt] of flyTargets.entries()) {
      const fIdx = matchFrom[tIdx]!
      if (fIdx < 0) continue
      bonds.set(tgt.key, { wall: -1, picture: outPicts[tIdx]! })
      const fCard = fromCards[fIdx]!
      const end = flightEnd(tIdx, fIdx)
      if (keepIdx.has(tIdx)) {
        flights.push({
          key: tgt.key,
          twin: fCard.key,
          from: fCard,
          sets: fromLook.keeps ? undefined : (rawFrom[fIdx] as unknown as { layer?: number }).layer,
          seenBy: lens,
          velocity: velOf(fCard),
          to: tgt.key,
          a: 0,
          b: end,
          sign: qSign(fCard, tgt),
          turn: ch.turns,
          lift: ch.lift,
        })
        continue
      }
      const zoomUp = 1.05
      const [fx, fy, fz] = fCard.at
      const fastSplit = effDist(tIdx, fIdx) / (ch.pace * laneH) <= durByDist(dist2D(fromCards[fIdx]!.at, flyTargets[tIdx]!.at))
      const ghost: CardPose = { ...toSceneCard(tgt, 0, lens), key: tgt.key, picture: outPicts[tIdx]! }
      const [gx, gy] = project(lens, tgt.at)
      const relPts = cardQuadCorners(ghost, ...shapeOf(ghost)).map((p) => {
        const [px, py] = project(lens, p)
        return [px - gx, py - gy, 0] as Vec3
      })
      const fit = shrinkToFit(lens, fCard, relPts, [gx, gy])
      const hostFar = zoomUp * Math.max(...cardRibbonOutline(fCard, ...shapeOf(fCard), 8).map((p) => FOCAL_LEN - p[2]))
      flights.push({
        key: tgt.key,
        from:
          fastSplit && !fCard.drum
            ? {
                ...fCard,
                key: tgt.key,
                picture: outPicts[tIdx]!,
                at: [fx * zoomUp, fy * zoomUp, FOCAL_LEN - (FOCAL_LEN - fz) * zoomUp],
                size: fCard.size * zoomUp * 0.9,
                shape: shapeOf(fCard),
              }
            : {
                ...ghost,
                at: unproject(lens, [fit.at[0], fit.at[1], lens.zoom / hostFar]),
                size: (fit.k * ghost.size * hostFar) / (FOCAL_LEN - tgt.at[2]),
                clip: fCard.clip,
              },
        seenBy: lens,
        velocity: velOf(fCard),
        to: tgt.key,
        a: 0,
        b: end,
        sign: qSign(fCard, tgt),
        turn: ch.turns,
        lift: ch.lift,
        behind: flyTargets[topTargetOf.get(fIdx)!]!.key,
      })
    }

    for (const [i, fCard] of fromCards.entries()) {
      if (!usedFrom[i]) {
        flights.push({
          key: fCard.key,
          twin: fCard.key,
          from: fCard,
          sets: fromLook.keeps ? undefined : (rawFrom[i] as unknown as { layer?: number }).layer,
          seenBy: lens,
          velocity: velOf(fCard),
          cut: fromLook.framed ? 2 : undefined,
          fades: risesList.length ? ch.rise[0] : undefined,
          to: { ...fCard, at: [4 * fCard.at[0], 4 * fCard.at[1], FOCAL_LEN - 4 * (FOCAL_LEN - fCard.at[2])], haze: 1 },
          a: 0,
          b: ch.takes[1],
        })
      }
    }

    for (const tgt of comesList) {
      flights.push({
        key: tgt.key,
        from: toSceneCard(toLook.comes(tgt, tTo), toLook.framed ? 2 : 0, lens),
        seenBy: lens,
        velocity: [0, 0, 0],
        to: tgt.key,
        a: 0,
        b: ch.takes[1],
        comes: true,
      })
    }

    return { into: idx, flights, from: fromR, to: toR, orders: [], rises: new Set(risesList.map((c) => c.key)) }
  }

  const buildWayPlan = (
    heroCards: CardPose[],
    wallR: Rect,
    srcLens: CardLens,
    slideU: number,
    preserveBonds: boolean,
    lookIdx = activeLook,
    timeAt = clockT,
    extraMaps: Array<Map<number, CardPose>> = []
  ) => {
    const look = built!.looks[lookIdx]!
    const toLens = lensForRect(wallR, built!.zoom)
    const ov = CAT_CONFIG.over
    const grabR = clipRect(expandRect(wallR, 2 + 240 * (1 - slideU)), fullView())
    const diagScore = (c: CardPose) => {
      const [sx, sy] = project(srcLens, c.at)
      return (sx - grabR.left) / grabR.width + (grabR.top + grabR.height - sy) / grabR.height
    }
    const inAnyExtra = (c: CardPose) =>
      extraMaps.some((m) => {
        const alt = m.get(c.key)
        return !!alt && boxHitsRect(screenBoxOf(srcLens, alt), clipRect(wallR, fullView()))
      })
    const fromCards = heroCards
      .filter((c) => boxHitsRect(screenBoxOf(srcLens, c), grabR) || inAnyExtra(c))
      .sort((a, b) => diagScore(a) - diagScore(b))

    const [gcx, gcy] = [grabR.left + grabR.width / 2, grabR.top + grabR.height / 2]
    const distCenter = (c: PresetCard) => {
      const [sx, sy] = project(toLens, c.at)
      return Math.hypot(sx - gcx, sy - gcy)
    }
    const toCards = livesWithBonds(look, timeAt)
      .filter((c) => c.haze < 0.99 && boxHitsRect(screenBoxOf(toLens, toSceneCard(c, 0, toLens)), wallR))
      .sort((a, b) => a.at[2] - b.at[2] || distCenter(b) - distCenter(a))

    const wantsFromWall = (c: PresetCard) => look.takes?.(c) ?? true
    const pairMap = new Map<number, PresetCard>()
    const arrTimes = new Map<number, number>()
    const depTimes = new Map<number, number>()
    let gathersRange = CAT_CONFIG.over.gathers

    if (preserveBonds) {
      const byKey = new Map(toCards.map((c) => [c.key, c]))
      for (const [tKey, b] of bonds) {
        const hit = byKey.get(tKey)
        if (hit && wantsFromWall(hit)) pairMap.set(b.wall, hit)
      }
    } else if (look.round) {
      bonds.clear()
      const elig = toCards.filter(wantsFromWall)
      const takeCount = Math.min(elig.length, fromCards.length)
      const picked: CardPose[] = []
      const usedP = new Map<number, number>()
      let cursor = fromCards.length - 1
      for (let i = 0; i < takeCount; i++) {
        const neigh = [i - 1, i - 2, i + 1 - takeCount, i + 2 - takeCount].flatMap((j) =>
          j >= 0 && j < i ? [picked[j]!.picture] : []
        )
        let bestIdx = cursor
        let bestScore = Infinity
        for (let idx = cursor; idx >= takeCount - 1 - i; idx--) {
          const pic = fromCards[idx]!.picture
          const sc = (usedP.get(pic) ?? 0) * 10 + (neigh.includes(pic) ? 100 : 0) + (cursor - idx)
          if (sc < bestScore) {
            bestIdx = idx
            bestScore = sc
          }
        }
        const chosen = fromCards[bestIdx]!
        picked.push(chosen)
        usedP.set(chosen.picture, (usedP.get(chosen.picture) ?? 0) + 1)
        cursor = bestIdx - 1
        while (cursor >= 0 && picked.includes(fromCards[cursor]!)) cursor--
        if (bestIdx < fromCards.length - 1 && !picked.includes(fromCards[bestIdx + 1]!)) cursor = bestIdx + 1
      }
      picked.sort((a, b) => fromCards.indexOf(a) - fromCards.indexOf(b))
      const hasDup = (i: number) =>
        [i - 2, i - 1, i + 1, i + 2].some(
          (j) => picked[(j + takeCount) % takeCount] !== picked[i] && picked[(j + takeCount) % takeCount]!.picture === picked[i]!.picture
        )
      for (let i = 0; i < takeCount; i++) {
        if (hasDup(i)) {
          for (let j = Math.max(0, i - 3); j < Math.min(takeCount, i + 4); j++) {
            if (j === i) continue
            ;[picked[i], picked[j]] = [picked[j]!, picked[i]!]
            if (!hasDup(i) && !hasDup(j)) break
            ;[picked[i], picked[j]] = [picked[j]!, picked[i]!]
          }
        }
      }
      const unpicked = fromCards.filter((c) => !picked.includes(c))
      unpicked.forEach((c, i) => depTimes.set(c.key, lerp(ov.away[0], ov.away[1], unpicked.length > 1 ? i / (unpicked.length - 1) : 0)))

      gathersRange = ov.gathers
      const [g0, g1] = ov.gathers
      const gateTime = gatherTime(look, g0, gathersRange)
      const frontTarget = livesWithBonds(look, gateTime)
        .filter((c) => wantsFromWall(c) && quatRotate(c.q, [0, 0, 1])[2] > ov.round.faces)
        .map((c) => project(toLens, c.at))
        .sort((a, b) => Math.hypot(a[0] - gcx, a[1] - gcy) - Math.hypot(b[0] - gcx, b[1] - gcy))[0]

      const arrU = picked.map((_, i) => {
        if (i === 0) return g0
        const goalT = gateTime + (i * look.round!) / baseCountOf(look)
        let [lo, hi] = [g0, g1]
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2
          if (gatherTime(look, mid, gathersRange) < goalT) lo = mid
          else hi = mid
        }
        return hi
      })
      const slideBack = (i: number) => {
        const goalT = gatherTime(look, arrU[i]!, gathersRange) - (ov.round.ride * look.round!) / baseCountOf(look)
        let [lo, hi] = [arrU[i]! - 0.5, arrU[i]!]
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2
          if (gatherTime(look, mid, gathersRange) < goalT) lo = mid
          else hi = mid
        }
        return arrU[i]! - hi
      }
      let prevDep = ov.away[1]
      picked.forEach((c, i) => {
        const [sx, sy] = project(srcLens, c.at)
        const d = frontTarget ? Math.hypot(frontTarget[0] - sx, frontTarget[1] - sy) : 0
        const dur = clamp(d / (SECTION_LENGTHS.over * fieldRect.height * ov.speed), ...ov.takes)
        prevDep = Math.max(prevDep + ov.after, arrU[i]! - slideBack(i) - dur)
        depTimes.set(c.key, Math.max(ov.away[1], Math.min(prevDep, arrU[i]! - slideBack(i) - ov.takes[0])))
      })

      const freeKeys = new Set(elig.map((c) => c.key))
      let refPt: [number, number] = frontTarget ? [frontTarget[0], frontTarget[1]] : [gcx, gcy]
      picked.forEach((c, i) => {
        const gT = gatherTime(look, arrU[i]!, gathersRange)
        let pick: PresetCard | null = null
        let bestD = Infinity
        for (const k of freeKeys) {
          const cand = lifeWithBond(look, k, gT)
          if (!cand || quatRotate(cand.q, [0, 0, 1])[2] < 0.25) continue
          const [sx, sy] = project(toLens, cand.at)
          const d = Math.hypot(sx - refPt[0], sy - refPt[1])
          if (d < bestD) {
            pick = cand
            bestD = d
          }
        }
        if (pick) {
          if (i === 0) refPt = [project(toLens, pick.at)[0], project(toLens, pick.at)[1]]
          freeKeys.delete(pick.key)
          pairMap.set(c.key, pick)
          arrTimes.set(c.key, arrU[i]!)
          bonds.set(pick.key, { wall: c.key, picture: c.picture })
        }
      })
    } else {
      bonds.clear()
      const elig = toCards.filter(wantsFromWall)
      const pickedSet = new Set<CardPose>()
      const counts = new Map<number, number>()
      for (let cap = 1; pickedSet.size < Math.min(elig.length, fromCards.length); cap++) {
        for (let i = fromCards.length - 1; i >= 0 && pickedSet.size < elig.length; i--) {
          const c = fromCards[i]!
          if (!pickedSet.has(c) && (counts.get(c.picture) ?? 0) < cap) {
            pickedSet.add(c)
            counts.set(c.picture, (counts.get(c.picture) ?? 0) + 1)
          }
        }
      }
      const picked = fromCards.filter((c) => pickedSet.has(c))
      const dests = elig.slice(elig.length - picked.length)
      const pMap = new Map(toCards.map((c) => [c.key, c.picture]))
      dests.forEach((d, i) => pMap.set(d.key, picked[i]!.picture))
      const dist3 = (a: PresetCard, b: PresetCard) => Math.hypot(...[0, 1, 2].map((k) => a.at[k]! - b.at[k]!))
      let minSpace = Infinity
      for (let i = 0; i < toCards.length; i++) {
        for (const o of toCards.slice(i + 1)) minSpace = Math.min(minSpace, dist3(toCards[i]!, o))
      }
      const nbrs = new Map(dests.map((d) => [d.key, toCards.filter((o) => o !== d && dist3(o, d) < 2.05 * minSpace)]))
      const dup = (d: PresetCard, pic: number) => nbrs.get(d.key)!.some((o) => pMap.get(o.key) === pic)
      for (const [i, d] of dests.entries()) {
        if (dup(d, picked[i]!.picture)) {
          for (let j = Math.max(0, i - 4); j < Math.min(dests.length, i + 5); j++) {
            if (j === i) continue
            const [pi, pj] = [picked[i]!, picked[j]!]
            ;[picked[i], picked[j]] = [pj, pi]
            pMap.set(d.key, pj.picture)
            pMap.set(dests[j]!.key, pi.picture)
            if (!dup(d, pj.picture) && !dup(dests[j]!, pi.picture)) break
            ;[picked[i], picked[j]] = [pi, pj]
            pMap.set(d.key, pi.picture)
            pMap.set(dests[j]!.key, pj.picture)
          }
        }
      }
      dests.forEach((d, i) => {
        pairMap.set(picked[i]!.key, d)
        bonds.set(d.key, { wall: picked[i]!.key, picture: d.picture })
      })
    }

    const toRank = new Map(toCards.map((c, i) => [c.key, i]))
    const rankOf = (c?: PresetCard) => (c ? toRank.get(c.key)! : Infinity)
    const pairs = fromCards.map((c) => ({ c, l: pairMap.get(c.key) }))
    if (preserveBonds) pairs.sort((a, b) => rankOf(a.l) - rankOf(b.l))

    const endPos = look.end()
    const rawSched = pairs.map(({ c, l }, i) => {
      const rank = pairs.length > 1 ? i / (pairs.length - 1) : 0
      const outPose: CardPose = preserveBonds
        ? { ...pushOffscreen(srcLens, c), lens: srcLens }
        : look.round
        ? { ...c, at: [c.at[0], c.at[1], c.at[2] - 5 * (FOCAL_LEN - c.at[2])], haze: 1, lens: srcLens }
        : { ...c, at: endPos, haze: 1, lens: toLens }
      const [pa, pb] = [project(srcLens, c.at), l ? project(toLens, l.at) : project(outPose.lens!, outPose.at)]
      const trip = Math.max(1, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]))
      const dep = depTimes.get(c.key) ?? lerp(ov.leaves[0], ov.leaves[1], rank)
      return {
        c,
        l,
        rank,
        out: outPose,
        trip,
        a: dep,
        b: arrTimes.get(c.key) ?? dep + (!l && look.round && !preserveBonds ? ov.takes[1] : clamp(trip / (SECTION_LENGTHS.over * fieldRect.height * ov.speed), ...ov.takes)),
      }
    })

    let prevEnd = -Infinity
    for (const s of rawSched.filter((x) => x.l && !arrTimes.has(x.c.key)).sort((a, b) => rankOf(a.l) - rankOf(b.l))) {
      s.b = Math.max(s.b, prevEnd + ov.after)
      prevEnd = s.b
    }
    const byDep = [...rawSched].sort((a, b) => a.a - b.a)
    byDep.forEach((x, i) => {
      x.rank = byDep.length > 1 ? i / (byDep.length - 1) : 0
    })

    const slideAt = (a: number, b: number) => {
      const want = (ov.round.ride * look.round!) / baseCountOf(look)
      let [lo, hi] = [0.3, 0.95]
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2
        if (gatherTime(look, b, gathersRange) - gatherTime(look, a + mid * (b - a), gathersRange) > want) lo = mid
        else hi = mid
      }
      return lo
    }
    const orderMap = new Map([...arrTimes].sort((a, b) => a[1] - b[1]).map(([k], i) => [k, i]))

    const flights: FlightSpec[] = rawSched.map((x) => ({
      key: x.l ? x.l.key : x.c.key,
      twin: x.c.key,
      from: x.c,
      seenBy: srcLens,
      velocity: [0, 0, 0],
      to: x.l ? x.l.key : x.out,
      a: x.a,
      b: Math.min(x.b, ov.done),
      sinks: !x.l,
      rank: x.rank,
      turns: clamp(1 - (ov.turns.last * Math.hypot(fieldRect.width, fieldRect.height)) / x.trip, ...ov.turns.from),
      round: arrTimes.has(x.c.key),
      slides: arrTimes.has(x.c.key) ? slideAt(x.a, Math.min(x.b, ov.done)) : undefined,
      order: arrTimes.has(x.c.key) ? orderMap.get(x.c.key) ?? 0 : undefined,
      far: !x.l && !!look.round && !preserveBonds,
    }))

    const landed = new Set(pairs.flatMap((x) => (x.l ? [x.l.key] : [])))
    const spares = toCards.filter((c) => !landed.has(c.key) && wantsFromWall(c))
    const rises = new Map<number, [number, number]>()
    spares.forEach((c, i) => {
      if (look.rises?.(c)) {
        const start = lerp(ov.far[0], ov.far[1] - ov.comes, spares.length > 1 ? i / (spares.length - 1) : 0)
        rises.set(c.key, [start, start + ov.comes])
      }
    })
    for (const c of toCards) {
      if (landed.has(c.key) || rises.has(c.key)) continue
      const idx = spares.indexOf(c)
      const start = idx < 0 ? ov.near[0] : lerp(ov.far[0], ov.far[1] - ov.comes, spares.length > 1 ? idx / (spares.length - 1) : 0)
      flights.push({
        key: c.key,
        from: toSceneCard(look.comes(c, timeAt), 1, toLens),
        seenBy: toLens,
        velocity: [0, 0, 0],
        to: c.key,
        a: start,
        b: idx < 0 ? ov.near[1] : start + ov.comes,
        comes: true,
      })
    }

    const behind = Math.min(...fromCards.map((c) => project(srcLens, c.at)[2])) / 1.08
    const ahead = look.round
      ? ov.round.ahead *
        Math.max(
          ...[0, 0.5]
            .flatMap((off) =>
              livesWithBonds(look, gatherTime(look, ov.gathers[0], gathersRange) + (off * look.round!) / toCards.length)
                .map((c) => toSceneCard(c, 0, toLens))
                .flatMap((c) => [c.at, ...cardQuadCorners(c, ...shapeOf(c))])
            )
            .map((p) => project(toLens, p)[2]),
          ...fromCards.flatMap((c) => cardQuadCorners(c, ...shapeOf(c)).map((p) => project(srcLens, p)[2]))
        )
      : 0

    way = { flights, wall: wallR, behind, ahead, rises, gathers: gathersRange }
  }

  const evalWayFlight = (f: FlightSpec, ovU: number, look: LookPreset, lookT: number, src: CardPose): CardPose => {
    const toLens = lensForRect(field!, built!.zoom)
    const u = linearBand(ovU, [f.a, f.b])
    const isRound = f.round && typeof f.to === 'number'
    const slideFrac = isRound ? f.slides! : 1
    const slideEnd = f.a + slideFrac * (f.b - f.a)
    const trap = trapezoidRamp(u / slideFrac, clamp(CAT_CONFIG.over.soft / (slideFrac * (f.b - f.a)), 0.25, 0.4))
    const outEase = isRound ? 1 - smoothRange(trap, [1 - CAT_CONFIG.over.round.sinks, 1]) : 1

    const roundOutPose = (key: number, atT: number, k: number) => {
      const c = toSceneCard(lifeWithBond(look, key, atT)!, 1, toLens)
      const shift = k * CAT_CONFIG.over.round.out * c.size * shapeOf(c)[0]
      const len = Math.hypot(-c.at[0], -c.at[1], FOCAL_LEN - c.at[2]) || 1
      const ray: Vec3 = [-c.at[0] / len, -c.at[1] / len, (FOCAL_LEN - c.at[2]) / len]
      return { ...c, at: [c.at[0] + ray[0] * shift, c.at[1] + ray[1] * shift, c.at[2] + ray[2] * shift] as Vec3 }
    }

    const dst =
      typeof f.to === 'number'
        ? isRound && u < slideFrac
          ? roundOutPose(f.to, gatherTime(look, slideEnd), outEase)
          : toSceneCard(lifeWithBond(look, f.to, lookT)!, 1, toLens)
        : f.to

    if (f.comes) {
      return { ...lerpPose(src, dst, trapezoidRamp(u, 0.4)), key: f.key, q: dst.q, clip: look.framed ? 2 : 0, lens: toLens }
    }

    const [pA, pB] = [project(f.seenBy, src.at), project(dst.lens ?? toLens, dst.at)]
    let outSize = lerp(src.size * pA[2], dst.size * pB[2], trap)
    const backLim = way!.behind / (1 + 0.1 * (1 - (f.rank ?? 1)))
    const backM = lerp(pA[2], backLim, smoothRange(u, [0, 0.35]))
    const riseM = smoothRange(u, f.sinks ? [0.05, 0.8] : [0.08, 1])
    const aheadM = lerp(pA[2], way!.ahead * CAT_CONFIG.over.round.apart ** (f.order ?? 0), smoothRange(u, [0, 0.35 * slideFrac]))
    const m = isRound
      ? 1 / lerp(1 / aheadM, 1 / pB[2], smoothRange(u, [0.5 * slideFrac, slideFrac]))
      : 1 / lerp(1 / (backM + (pB[2] - backLim) * riseM), 1 / pA[2] + (1 / pB[2] - 1 / backLim) * riseM, 0.15)
    let [sx, sy] = [lerp(pA[0], pB[0], trap), lerp(pA[1], pB[1], trap)]
    let q = quatSlerpLinear(
      src.q,
      dst.q,
      smoothRange(u, isRound ? [CAT_CONFIG.over.round.turns[0] * slideFrac, CAT_CONFIG.over.round.turns[1] * slideFrac] : [f.turns ?? 0.5, CAT_CONFIG.over.turns.to])
    )

    if (isRound && u < slideFrac) {
      const eps = 0.001
      const nxt = roundOutPose(f.to as number, gatherTime(look, slideEnd + eps), outEase)
      const pN = project(toLens, nxt.at)
      const k = (-hermiteVelWeight(1 - u / slideFrac) * slideFrac * (f.b - f.a)) / eps
      sx += (pN[0] - pB[0]) * k
      sy += (pN[1] - pB[1]) * k
      outSize += (nxt.size * pN[2] - dst.size * pB[2]) * k
      const dq = quatNorm([
        nxt.q[0] * dst.q[3] - nxt.q[3] * dst.q[0] - nxt.q[1] * dst.q[2] + nxt.q[2] * dst.q[1],
        nxt.q[1] * dst.q[3] - nxt.q[3] * dst.q[1] - nxt.q[2] * dst.q[0] + nxt.q[0] * dst.q[2],
        nxt.q[2] * dst.q[3] - nxt.q[3] * dst.q[2] - nxt.q[0] * dst.q[1] + nxt.q[1] * dst.q[0],
        nxt.q[3] * dst.q[3] + nxt.q[0] * dst.q[0] + nxt.q[1] * dst.q[1] + nxt.q[2] * dst.q[2],
      ])
      const vLen = Math.hypot(dq[0], dq[1], dq[2]) * Math.sign(dq[3] || 1)
      const ang = Math.abs(vLen) < 1e-12 ? 0 : (2 * Math.atan2(Math.abs(vLen), Math.abs(dq[3])) * k) / vLen
      q = quatNorm([
        Math.sin(ang / 2) * (dq[0] / (vLen || 1)) * q[3] + q[0],
        q[1],
        q[2],
        q[3],
      ]) // exact axis-angle compose below:
      const qVel = [0, 1, 2].map((idx) => dq[idx]! * ang) as Vec3
      const qvLen = Math.hypot(...qVel)
      if (qvLen > 1e-9) {
        const s = Math.sin(qvLen / 2) / qvLen
        const stepQ: Quat = [qVel[0] * s, qVel[1] * s, qVel[2] * s, Math.cos(qvLen / 2)]
        q = quatNorm([
          stepQ[3] * q[0] + stepQ[0] * q[3] + stepQ[1] * q[2] - stepQ[2] * q[1],
          stepQ[3] * q[1] - stepQ[0] * q[2] + stepQ[1] * q[3] + stepQ[2] * q[0],
          stepQ[3] * q[2] + stepQ[0] * q[1] - stepQ[1] * q[0] + stepQ[2] * q[3],
          stepQ[3] * q[3] - stepQ[0] * q[0] - stepQ[1] * q[1] - stepQ[2] * q[2],
        ])
      }
    }

    const mixLens: CardLens = {
      zoom: f.seenBy.zoom * (toLens.zoom / f.seenBy.zoom) ** trap,
      shift: [lerp(f.seenBy.shift[0], toLens.shift[0], trap), lerp(f.seenBy.shift[1], toLens.shift[1], trap)],
    }
    const [sa, sb] = [shapeOf(src), shapeOf(dst)]
    return {
      ...lerpPose(src, { ...dst, key: f.key }, trap),
      key: f.key,
      picture: src.picture,
      at: unproject(mixLens, [sx, sy, m]),
      felt: isRound ? unproject(mixLens, [sx, sy, 1 / lerp(1 / pA[2], 1 / pB[2], trap)]) : undefined,
      size: outSize / m,
      q,
      haze: lerp(src.haze, dst.haze, smoothRange(u, f.sinks ? [0.65, 0.92] : [0.4, 1])),
      clip: 1,
      shape: src.shape || dst.shape ? [lerp(sa[0], sb[0], trap), lerp(sa[1], sb[1], trap)] : null,
      lens: mixLens,
    }
  }

  const evalSwapFlight = (f: FlightSpec, u: number, toLook: LookPreset, toT: number, src: CardPose): CardPose => {
    const toLens = lensForRect(field!, built!.zoom)
    const rawDst = typeof f.to === 'number' ? lifeWithBond(toLook, f.to, toT) : null
    const dst = rawDst ? toSceneCard(rawDst, 1, toLens) : typeof f.to === 'number' ? src : f.to
    const e = heptic01(u)
    const w = hermiteEaseOut(u)
    const span = f.b - f.a
    const [pA, pB] = [project(f.seenBy, src.at), project(toLens, dst.at)]
    const vA = projectVel(f.seenBy, src.at, f.velocity)
    const xy: [number, number] = [0, 1].map((k) => w * pA[k]! + hermiteVelWeight(u) * vA[k]! * span + (1 - w) * pB[k]!) as [number, number]
    const sz = lerp(src.size, dst.size, e)
    const apparentSz = w * src.size * pA[2] + hermiteVelWeight(u) * src.size * vA[2] * span + (1 - w) * dst.size * pB[2]
    const lift = f.lift ? 1 + f.lift * (smoothRange(u, [0, 0.3]) - smoothRange(u, [f.turn?.[1] ?? 0.85, 1])) : 1
    const mixLens: CardLens = {
      zoom: f.seenBy.zoom * (toLens.zoom / f.seenBy.zoom) ** (1 - w),
      shift: [lerp(f.seenBy.shift[0], toLens.shift[0], 1 - w), lerp(f.seenBy.shift[1], toLens.shift[1], 1 - w)],
    }
    const [sa, sb] = [shapeOf(src), shapeOf(dst)]
    const screenPt: [number, number, number] = [xy[0], xy[1], (apparentSz / sz) * lift]
    return {
      ...lerpPose(src, { ...dst, key: f.key }, e),
      key: f.key,
      picture: src.picture,
      at: unproject(mixLens, screenPt),
      size: sz / lift,
      drum: scaleDrum(lerpPose(src, dst, e).drum, sz / lift / (dst.drum ? dst.size : src.size)),
      felt: f.lift ? unproject(mixLens, [xy[0], xy[1], apparentSz / sz]) : undefined,
      q: f.sign
        ? quatNorm([0, 1, 2, 3].map((k) => lerp(src.q[k]!, f.sign! * dst.q[k]!, f.turn ? smoothRange(u, f.turn) : e)) as Quat)
        : quatSlerpLinear(src.q, dst.q, f.turn ? smoothRange(u, f.turn) : e),
      haze: toLook.hazeAt ? lerp(src.haze, toLook.hazeAt(unproject(toLens, screenPt)), smoothRange(u, [0, 0.35])) : lerp(src.haze, dst.haze, f.fades ? smoothRange(u, [0, f.fades]) : e),
      clip: f.cut ?? (f.comes ? (toLook.framed ? 2 : 0) : 1),
      shape: src.shape || dst.shape ? [lerp(sa[0], sb[0], e), lerp(sa[1], sb[1], e)] : null,
      lens: mixLens,
    }
  }

  type CatSceneItem = {
    card: CardPose
    goal: CardPose
    twin?: number
    free?: boolean
    layer?: number
    goes?: number
    under?: number
    sinks?: boolean
    sets?: number
    rises?: boolean
  }

  const staticLookItems = (look: LookPreset, t: number, skip: Set<number>, lens: CardLens, swap?: SwapPlan): CatSceneItem[] => {
    const underMap = new Map(look.keeps && swap ? swap.flights.flatMap((f) => (f.behind === undefined ? [] : [[f.key, f.behind]])) : [])
    return livesWithBonds(look, t)
      .filter((c) => !skip.has(c.key))
      .map((raw) => {
        const c = toSceneCard(raw, look.framed ? 2 : 0, lens)
        const layer = (raw as unknown as { layer?: number }).layer
        return {
          card: c,
          goal: c,
          layer: look.keeps ? undefined : layer,
          goes: layer,
          under: underMap.get(raw.key),
        }
      })
  }

  const hasSwap = (k: number) => k > 0 && k < 7 && built!.looks[k - 1] !== built!.looks[k]
  const baseLookIndex = (k: number) => {
    let i = k
    while (i > 0 && CATEGORY_PRESET_NAMES[i - 1] === CATEGORY_PRESET_NAMES[k]) i--
    return i
  }
  const restRange = (k: number): [number, number] => [k + (hasSwap(k) ? CAT_CONFIG.change.over : 0), k + 1]
  const getRestSteps = (k: number) => {
    const [a, b] = restRange(k)
    return Math.round(((b - a) * CAT_CONFIG.change.steps) / CAT_CONFIG.change.over)
  }

  const evalWayScene = (ovU: number, lens: CardLens, resolveSrc: (f: FlightSpec) => CardPose) => {
    const look = built!.looks[0]!
    const t = gatherTime(look, ovU)
    const liveKeys = new Set(look.lives(t).map((c) => c.key))
    const items: CatSceneItem[] = []
    const flying = new Map<number, number>()
    const quiet = new Set<number>()
    const handled = new Set<number>()

    for (const f of way!.flights) {
      const u = linearBand(ovU, [f.a, f.b])
      handled.add(f.key)
      if ((f.sinks && u >= 1) || (f.comes && u <= 0) || (typeof f.to === 'number' && u >= 1 && !liveKeys.has(f.to))) continue
      const landed = typeof f.to === 'number' ? lifeWithBond(look, f.to, t) : null
      const done = u >= 1 && landed !== null
      const card = done ? toSceneCard(landed, f.comes ? (look.framed ? 2 : 0) : 1, lens) : evalWayFlight(f, ovU, look, t, resolveSrc(f))
      if (u > 0 && u < 1) flying.set(f.key, u)
      if (f.far) quiet.add(f.key)
      const goal = landed ? (f.comes ? card : toSceneCard(landed, 1, lens)) : (f.to as CardPose)
      items.push({
        card,
        goal,
        twin: f.twin,
        free: !(look.round && u < 1),
        layer: done && !look.keeps ? (landed as unknown as { layer?: number }).layer : undefined,
        goes: (landed as unknown as { layer?: number } | null)?.layer,
      })
    }

    for (const st of staticLookItems(look, t, handled, lens)) {
      const rRange = way!.rises.get(st.card.key)
      const haze = rRange ? Math.max(st.card.haze, 1 - smoothRange(ovU, rRange)) : st.card.haze
      const card = { ...st.card, haze }
      items.push({ ...st, card, goal: card, free: true })
    }

    const wideCut = unionRect(way!.wall, field!)
    const cut =
      ovU <= CAT_CONFIG.over.close[0]
        ? lerpCut(smoothRange(ovU, CAT_CONFIG.over.open), way!.wall, wideCut)
        : lerpCut(smoothRange(ovU, CAT_CONFIG.over.close), wideCut, field!)

    return { items, flying, quiet, cut }
  }

  const evalSwapScene = (swap: SwapPlan, u: number, lens: CardLens) => {
    const toLook = built!.looks[swap.into]!
    const toT = lookTimeAt(swap.into, swap.into + u * CAT_CONFIG.change.over)
    const items: CatSceneItem[] = []
    const flying = new Map<number, number>()
    const handled = new Set<number>()

    for (const f of swap.flights) {
      const fu = linearBand(u, [f.a, f.b])
      if (fu >= 1) continue
      handled.add(f.key)
      if (fu > 0) flying.set(f.key, fu)
      const card = evalSwapFlight(f, fu, toLook, toT, f.from)
      const rawGoal = typeof f.to === 'number' ? lifeWithBond(toLook, f.to, toT) : null
      const goal = f.comes ? card : rawGoal ? toSceneCard(rawGoal, 1, lens) : (f.to as CardPose)
      items.push({
        card,
        goal,
        twin: f.twin,
        free: f.comes && fu > 0,
        under: f.behind,
        goes: (rawGoal as unknown as { layer?: number } | null)?.layer,
        sinks: !rawGoal && !f.comes,
        sets: fu > 0 ? undefined : f.sets,
      })
    }

    for (const it of items) {
      const under = it.under === undefined ? null : items.find((o) => o.card.key === it.under)
      if (!under) continue
      const pA = projectItem(it.card, lens)
      const pB = projectItem(under.card, lens)
      if (!convexIntersects(pA.seen, pB.seen) || compareRayDepth(pA, pB, [0, 0, FOCAL_LEN]) !== 0) continue
      const near = Math.min(...pA.corners.map((c) => FOCAL_LEN - c[2]))
      const scale = (1.01 * Math.max(...pB.corners.map((c) => FOCAL_LEN - c[2]))) / Math.max(1, near)
      const [ax, ay, az] = it.card.at
      it.card = {
        ...it.card,
        at: [ax * scale, ay * scale, FOCAL_LEN - (FOCAL_LEN - az) * scale],
        size: it.card.size * scale,
        drum: scaleDrum(it.card.drum, scale),
      }
    }

    for (const st of staticLookItems(toLook, toT, handled, lens, swap)) {
      const r = swap.rises.has(st.card.key) && u < CAT_CONFIG.change.rise[1]
      const haze = r ? Math.max(st.card.haze, 1 - smoothRange(u, CAT_CONFIG.change.rise)) : st.card.haze
      const card = { ...st.card, haze }
      items.push({ ...st, card, goal: card, rises: r })
    }
    return { items, flying }
  }

  const evalPickScene = (pickCoord: number, lens: CardLens) => {
    const idx = clamp(Math.floor(pickCoord), 0, 6)
    if (hasSwap(idx) && pickCoord - idx < CAT_CONFIG.change.over) {
      const sw = swaps.get(idx)!
      const u = (pickCoord - idx) / CAT_CONFIG.change.over
      const { items, flying } = evalSwapScene(sw, u, lens)
      return { items, flying, quiet: new Set<number>(), cut: lerpCut(linearBand(u, [0, 1]), sw.from, sw.to), change: sw, u }
    }
    const look = built!.looks[idx]!
    return {
      items: staticLookItems(look, lookTimeAt(idx, pickCoord), new Set(), lens),
      flying: new Map<number, number>(),
      quiet: new Set<number>(),
      cut: field!,
    }
  }

  const airClockFromOver = (k: number) => SECTION_LENGTHS.over + k * SECTION_LENGTHS.each
  const evalSceneAtAirClock = (t: number, lens: CardLens) => {
    if (t >= SECTION_LENGTHS.over) return evalPickScene((t - SECTION_LENGTHS.over) / SECTION_LENGTHS.each, lens)
    const aheadMap = aheadFn ? new Map(aheadFn(heroEndU + t).cards.map((c) => [c.key, c])) : null
    return evalWayScene(t / SECTION_LENGTHS.over, lens, (f) => (f.twin === undefined ? f.from : aheadMap?.get(f.twin) ?? f.from))
  }

  const stepPaper = (segKey: number, lens: CardLens) => {
    if (!paperSegments.has(segKey)) {
      const nextStop = [0, 1, 2, 3, 4, 5, 6].find((k) => k > segKey && hasSwap(k)) ?? 7
      paperSegments.set(segKey, {
        from: segKey ? airClockFromOver(segKey) : 0,
        to: airClockFromOver(nextStop),
        rests: segKey ? airClockFromOver(segKey + CAT_CONFIG.change.over) : SECTION_LENGTHS.over,
        steps: [],
        done: false,
      })
    }
    const seg = paperSegments.get(segKey)!
    if (seg.done) return false
    const dtU = 1 / CAT_CONFIG.paper.steps
    const i = seg.steps.length
    const t = seg.from + i * dtU
    const prevSeg = [...paperSegments.values()].find((s) => s.to === seg.from)
    const tail = prevSeg?.steps.length ? materializeBuffer(prevSeg.steps, prevSeg.steps.length - 1, decodeAirMap) : undefined
    const prevMap = i ? materializeBuffer(seg.steps, i - 1, decodeAirMap) : tail ?? EMPTY_AIR_MAP
    const dt = i || tail ? dtU / CAT_CONFIG.paper.pace : 0
    const scene = evalSceneAtAirClock(t, lens)

    const nextMap = new Map<number, AirState>()
    const rootLens = field && built ? lensForRect(field, built.zoom) : lens
    for (const { card, twin } of scene.items) {
      const prevA = prevMap.get(card.key) ?? (twin === undefined ? undefined : prevMap.get(twin))
      const flu = scene.flying.get(card.key)
      if (flu === undefined && !prevA) continue
      const cLens = card.lens ?? lens
      const pos: Vec3 =
        rootLens === lens
          ? cLens === lens
            ? card.at
            : unproject(lens, project(cLens, card.at))
          : unproject(rootLens, project(cLens, card.at))
      const g =
        flu === undefined
          ? 0
          : CAT_CONFIG.felt * smoothsmooth(0, CAT_CONFIG.air, flu) * (1 - smoothsmooth(CAT_CONFIG.lands, 1, flu)) * (scene.quiet.has(card.key) ? CAT_CONFIG.goes : 1)
      const nextA =
        flu === undefined
          ? decayAir(prevA!, pos, dt)
          : stepMotionAir(prevA, pos, card.q, dt, (g * rootLens.zoom * FOCAL_LEN) / Math.max(1, FOCAL_LEN - pos[2]))
      const [, merged] = mergeCardAndAir(card, { ...nextA, line: prevA?.line, aim: prevA?.aim }, dt, true)
      const isQuiet =
        flu === undefined &&
        Math.abs(merged.bend) < 0.001 &&
        Math.abs(merged.bends) < 0.01 &&
        merged.flutter < 1e-4 &&
        Math.abs(merged.flutters) < 0.001 &&
        (Math.abs(card.bend) < 1e-6 || merged.line === undefined || Math.abs(wrapAxis(merged.line - card.axis)) < 0.001)
      if (!isQuiet) nextMap.set(card.key, merged)
    }

    seg.steps.push(nextMap)
    if (t + dtU >= seg.to - 1e-9 || (t >= seg.rests && !nextMap.size)) seg.done = true
    return true
  }

  const smoothsmooth = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }

  const sampleAirAt = (t: number): Map<number, AirState> => {
    let seg: { from: number; to: number; rests: number; steps: Array<Map<number, AirState> | Float64Array>; done: boolean } | undefined
    for (const s of paperSegments.values()) if (s.from <= t && (!seg || s.from > seg.from)) seg = s
    if (!seg?.steps.length) return EMPTY_AIR_MAP
    const f = (t - seg.from) * CAT_CONFIG.paper.steps
    const maxI = seg.steps.length - 1
    if (f >= maxI) return materializeBuffer(seg.steps, maxI, decodeAirMap)
    const i = Math.max(0, Math.floor(f))
    const u = f - i
    const ma = materializeBuffer(seg.steps, i, decodeAirMap)
    const mb = materializeBuffer(seg.steps, i + 1, decodeAirMap)
    const out = new Map<number, AirState>()
    for (const [k, a] of ma) {
      const b = mb.get(k)
      out.set(
        k,
        b
          ? {
              ...a,
              bend: lerp(a.bend, b.bend, u),
              axis: a.axis + wrapAxis(b.axis - a.axis) * u,
              flutter: lerp(a.flutter, b.flutter, u),
              phase: lerp(a.phase, b.phase, u),
              line: a.line === undefined || b.line === undefined ? a.line ?? b.line : a.line + wrapAxis(b.line - a.line) * u,
              aim: a.aim === undefined || b.aim === undefined ? a.aim ?? b.aim : a.aim + wrapAxis(b.aim - a.aim) * u,
            }
          : a
      )
    }
    for (const [k, b] of mb) if (!ma.has(k)) out.set(k, b)
    return out
  }

  const bakeOneUnit = (lens: CardLens): boolean => {
    const looks = built!.looks
    if (!way && aheadFn && wallBox) {
      const sc = aheadFn(overEndU)
      const slide = evaluateMainTimeline(overEndU).slide
      const extras = [new Map(aheadFn(heroEndU).cards.map((c) => [c.key, c])), new Map(aheadFn(HERO_LAND_RANGE[1]).cards.map((c) => [c.key, c]))]
      buildWayPlan(sc.cards, wallBox, sc.lens, slide, false, 0, 0, extras)
      return true
    }
    if (way && stepPaper(0, lens)) return true
    const wayN = SECTION_LENGTHS.over * CAT_CONFIG.paper.steps
    if (way && aheadFn && wayOrders.length <= wayN) {
      const idx = wayOrders.length
      const { items } = evalSceneAtAirClock((idx / wayN) * SECTION_LENGTHS.over, lens)
      const prev = idx ? materializeBuffer(wayOrders, idx - 1, decodeDepthGraph) : EMPTY_GRAPH
      wayOrders.push(sortItems(items, lens, prev).last)
      return true
    }
    for (let k = 0; k < 7; k++) {
      if (hasSwap(k)) {
        if (!swaps.has(k)) {
          swaps.set(k, buildSwap(k, lens))
          return true
        }
        if (stepPaper(k, lens)) return true
        const sw = swaps.get(k)!
        const ordIdx = sw.orders.length
        if (ordIdx <= CAT_CONFIG.change.steps) {
          const prev = ordIdx
            ? materializeBuffer(sw.orders, ordIdx - 1, decodeDepthGraph)
            : looks[k - 1]!.keeps
            ? materializeBuffer(rests.get(k - 1)!, getRestSteps(k - 1), decodeDepthGraph)
            : EMPTY_GRAPH
          const { items } = evalSwapScene(sw, ordIdx / CAT_CONFIG.change.steps, lens)
          sw.orders.push(sortSceneItems(items, lens, prev, ordIdx > 0).last)
          return true
        }
      }
      if (looks[k]!.keeps) {
        const list = rests.get(k) ?? []
        rests.set(k, list)
        const nSteps = getRestSteps(k)
        const idx = list.length
        if (idx <= nSteps) {
          const prev = idx
            ? materializeBuffer(list, idx - 1, decodeDepthGraph)
            : hasSwap(k)
            ? materializeBuffer(swaps.get(k)!.orders, CAT_CONFIG.change.steps, decodeDepthGraph)
            : looks[k - 1] === looks[k]
            ? materializeBuffer(rests.get(k - 1)!, getRestSteps(k - 1), decodeDepthGraph)
            : EMPTY_GRAPH
          const [ra, rb] = restRange(k)
          const stItems = staticLookItems(looks[k]!, lookTimeAt(k, ra + ((rb - ra) * idx) / nSteps), new Set(), lens, swaps.get(baseLookIndex(k)))
          list.push(sortSceneItems(stItems, lens, prev, false).last)
          return true
        }
      }
    }
    return false
  }

  const sortItems = (items: CatSceneItem[], lens: CardLens, prev = depthGraph) => {
    const res = sortSceneItems(items, lens, prev, false)
    depthGraph = res.last
    return res
  }

  const stepBakeBudget = (lens: CardLens) => {
    const deadline = performance.now() + (opts.budget ?? CAT_CONFIG.change.budget)
    while (performance.now() < deadline && bakeOneUnit(lens));
  }

  const pickGraphAt = (list: Array<DepthGraph | Float64Array> | undefined, u: number, steps: number) =>
    list?.length ? materializeBuffer(list, Math.min(clamp(Math.floor(u * steps + 1e-9), 0, steps), list.length - 1), decodeDepthGraph) : undefined

  const sentPieces = new Set<string>()
  const encodeOrders = (arr: Array<DepthGraph | Float64Array>) =>
    arr.map((_, i) => encodeDepthGraph(materializeBuffer(arr, i, decodeDepthGraph)))

  return {
    get field() {
      return field
    },
    makeOne: () => !!field && !!built && bakeOneUnit(lensForRect(field, built.zoom)),
    pieces() {
      const out: unknown[] = []
      const emit = (tag: string, ready: boolean, build: () => unknown) => {
        if (ready && !sentPieces.has(tag)) {
          sentPieces.add(tag)
          out.push(build())
        }
      }
      emit('way', !!way, () => ({ kind: 'way', way, bonds: [...bonds] }))
      for (const [k, seg] of paperSegments) {
        emit(`paper ${k}`, seg.done, () => ({
          kind: 'paper',
          k,
          paper: {
            ...seg,
            steps: seg.steps.map((_, i) => encodeAirMap(materializeBuffer(seg.steps, i, decodeAirMap))),
          },
        }))
      }
      emit('way orders', wayOrders.length > SECTION_LENGTHS.over * CAT_CONFIG.paper.steps, () => ({
        kind: 'way orders',
        steps: encodeOrders(wayOrders),
      }))
      for (const [k, sw] of swaps) {
        emit(`swap ${k}`, true, () => ({ kind: 'swap', k, swap: { ...sw, orders: [] }, bonds: [...bonds] }))
        emit(`orders ${k}`, sw.orders.length > CAT_CONFIG.change.steps, () => ({
          kind: 'orders',
          k,
          steps: encodeOrders(sw.orders),
        }))
      }
      for (const [k, list] of rests) {
        emit(`rest ${k}`, list.length > getRestSteps(k), () => ({
          kind: 'rest',
          k,
          steps: encodeOrders(list),
        }))
      }
      return out
    },
    feed(cast: number, msg: { kind: string; k?: number; way?: WayPlan; paper?: { from: number; to: number; rests: number; steps: Float64Array[]; done: boolean }; swap?: SwapPlan; steps?: Float64Array[]; bonds?: Array<[number, { wall: number; picture: number }]> }) {
      if (cast !== castGen || fedByWorker) return
      if (msg.bonds) for (const [k, v] of msg.bonds) bonds.set(k, v)
      if (msg.kind === 'way' && msg.way) way ??= msg.way
      else if (msg.kind === 'paper' && msg.k !== undefined && msg.paper) paperSegments.set(msg.k, msg.paper)
      else if (msg.kind === 'way orders' && msg.steps) wayOrders = msg.steps
      else if (msg.kind === 'swap' && msg.k !== undefined && msg.swap) {
        if (!swaps.has(msg.k)) swaps.set(msg.k, msg.swap)
      } else if (msg.kind === 'orders' && msg.k !== undefined && msg.steps) {
        const sw = swaps.get(msg.k)
        if (sw) sw.orders = msg.steps
      } else if (msg.k !== undefined && msg.steps) {
        rests.set(msg.k, msg.steps)
      }
    },
    resize(next: Rect) {
      fieldRect = next
      built = null
      way = null
      clearPlans()
      bonds.clear()
    },
    step(
      _dt: number,
      state: { over: number; pick?: number; slide?: number; field: Rect | null; wall: Rect | null },
      passage: {
        cards: CardPose[]
        lens: CardLens
        ahead?: ((u: number) => { cards: CardPose[]; lens: CardLens }) | null
        casts?: number
        made?: boolean
      }
    ) {
      field = state.field
      if (state.wall) wallBox = state.wall
      for (const c of passage.cards) cacheCards.set(c.key, c)
      aheadFn = passage.ahead ?? null
      if (aheadFn && passage.casts !== castGen) {
        castGen = passage.casts!
        way = null
        clearPlans()
        bonds.clear()
        fedByWorker = false
      }
      const canBake = opts.fed ? fedByWorker : !aheadFn || !!passage.made

      if (!field || state.over <= 0) {
        prevOver = state.over
        clockT = 0
        activeLook = 0
        cacheCards = new Map(passage.cards.map((c) => [c.key, c]))
        depthGraph = EMPTY_GRAPH
        if (!field) return null
        ensureLooks(field)
        if (!aheadFn) {
          way = null
          clearPlans()
          bonds.clear()
        } else if (canBake) {
          stepBakeBudget(lensForRect(field, built!.zoom))
        }
        return null
      }

      ensureLooks(field)
      const lens = lensForRect(field, built!.zoom)
      const looks = built!.looks
      const overU = state.over
      let scene: ReturnType<typeof evalPickScene>
      let airClock: number
      let targetGraph: DepthGraph | null = null
      let ignoreCoplanar = false

      if (overU < 1) {
        activeLook = 0
        if (!way || (!aheadFn && prevOver <= 0 && overU > 0)) {
          if (!state.wall) return null
          clearPlans()
          buildWayPlan(passage.cards, state.wall, passage.lens, state.slide ?? 1, prevOver >= 1)
          fedByWorker = true
        } else if (canBake) {
          stepBakeBudget(lens)
        }
        clockT = gatherTime(looks[0]!, overU)
        scene = evalWayScene(overU, lens, (f) => (f.twin === undefined ? f.from : cacheCards.get(f.twin) ?? f.from))
        airClock = overU * SECTION_LENGTHS.over
        if (!scene.items.every((it) => it.layer !== undefined)) {
          targetGraph = pickGraphAt(wayOrders, overU, SECTION_LENGTHS.over * CAT_CONFIG.paper.steps) ?? null
        }
      } else {
        const pick = Math.max(0, state.pick ?? 0)
        const idx = clamp(Math.floor(pick), 0, 6)
        activeLook = idx
        clockT = lookTimeAt(idx, pick)
        for (const sw of [...swaps.values()].sort((a, b) => b.into - a.into)) {
          if (pick >= sw.into) continue
          const alias = new Map<number, number>()
          for (const f of sw.flights) if (f.twin !== undefined && f.twin !== f.key) alias.set(f.key, f.twin)
          depthGraph = remapGraphKeys(depthGraph, alias)
        }
        if (canBake) stepBakeBudget(lens)
        for (let k = 1; k <= idx; k++) if (hasSwap(k) && !swaps.has(k)) swaps.set(k, buildSwap(k, lens))
        scene = evalPickScene(pick, lens)
        airClock = airClockFromOver(pick)
        if (scene.change) {
          targetGraph = pickGraphAt(scene.change.orders, scene.u!, CAT_CONFIG.change.steps) ?? depthGraph
          ignoreCoplanar = true
        } else if (looks[idx]!.keeps) {
          const [ra, rb] = restRange(idx)
          targetGraph = pickGraphAt(rests.get(idx), (pick - ra) / (rb - ra), getRestSteps(idx)) ?? null
        }
      }

      prevOver = overU
      let curSeg: { from: number } | undefined
      for (const s of paperSegments.values()) if (s.from <= airClock && (!curSeg || s.from > curSeg.from)) curSeg = s
      if (curSeg && prevPaperSeg === null && airClock > curSeg.from + 1e-9) fadeAt = airClock
      prevPaperSeg = curSeg ?? null

      let air = sampleAirAt(airClock)
      if (fadeAt !== null) {
        const u = clamp(Math.abs(airClock - fadeAt) / CAT_CONFIG.paper.fade, 0, 1)
        if (u >= 1) fadeAt = null
        else {
          const k = u * u * (3 - 2 * u)
          air = new Map([...air].map(([id, a]) => [id, { ...a, bend: a.bend * k, flutter: a.flutter * k }]))
        }
      }

      const items = scene.items.map((it) => {
        const a = air.get(it.card.key) ?? (it.twin === undefined ? undefined : air.get(it.twin))
        return a ? { ...it, card: mergeCardAndAir(it.card, a, 0)[0] } : it
      })

      const { cut } = scene
      if (!targetGraph) {
        if (items.every((it) => it.layer !== undefined)) {
          const sorted = [...items].sort((a, b) => a.layer! - b.layer!)
          depthGraph = { ranks: new Map(sorted.map((it, i) => [it.card.key, i])), shares: new Map() }
          return { cards: sorted.map((it) => it.card), cut, field, lens }
        }
        const res = sortSceneItems(items, lens, depthGraph, false)
        depthGraph = res.last
        return { cards: res.order.map((i) => items[i]!.card), cut, field, lens }
      }

      const sorted = sortSceneItems(items, lens, targetGraph, ignoreCoplanar)
      depthGraph = sorted.last
      return { cards: sorted.order.map((i) => items[i]!.card), cut, field, lens }
    },
  }
}
