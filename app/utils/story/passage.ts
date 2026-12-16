import {
  FOCAL_LEN,
  PAPER_DEFAULT,
  cardQuadCorners,
  clamp,
  lerp,
  lerpPose,
  makeBasePose,
  poseFromSimCard,
  quatFromAxisAngleVec,
  quatFromEuler,
  quatMul,
  quatNorm,
  quatRotate,
  smoothstep,
  vecCross,
  vecDot,
  type CardLens,
  type CardPose,
  type Quat,
  type RawSimCard,
  type Vec3,
} from './math'
import {
  HERO_IDLE_SPEC,
  HERO_LAND_RANGE,
  HERO_STAGE,
  HERO_TIMING,
  evaluateMainTimeline,
  heroMotionDecay,
  linearBand,
} from './timeline'
import { EMPTY_GRAPH, decodeDepthGraph, encodeDepthGraph, remapGraphKeys, sortDepthGraph, type DepthGraph } from './sort'
import { decodeAirMap, decayAir, encodeAirMap, mergeCardAndAir, stepMotionAir, wrapAxis, wrapPhase, type AirState } from './paper'
import { createHeroSim, heroCardSize, IDLE_POINTER, type PointerSample } from './heroSim'
import {
  WALL_CONF,
  WALL_KEY_BASE,
  aspectShape,
  buildWallGrid,
  projectWallPoint,
  slideWallRows,
  slotLocalX,
  slotPose3D,
  wallSlotVisible,
  type WallLayout,
} from './looks'
import type { Rect } from './customizationAndAgents'

const CAROUSEL_GEOM = {
  inner: 0.5,
  above: (22 * Math.PI) / 180,
  nearest: 2.6,
  wide: 0.4,
  high: 0.32,
}

const PASSAGE_FLIGHT = {
  spin: 0.25,
  lies: 0.55,
  left: 0.3,
  over: 0.65,
  sway: (6 * Math.PI) / 180,
  swings: 1.2,
  drift: 0.04,
}

const CAROUSEL_TIMING = {
  gathers: 0.5,
  comes: 0.13,
  still: 0.01,
  slides: 8,
  past: 0,
  rests: 0.03,
  ramp: 0.2,
}

const CLEARANCE = 14
const GATE_LATCH = 0.35
const GAP_WEIGHT = 4
const STILL_ID: Quat = [0, 0, 0, 1]
const FLIP_Y_Q: Quat = [0, 1, 0, 0]
const WALL_EXIT_AT = HERO_STAGE.land[1] - HERO_STAGE.fly
const FREEZE_END_U = HERO_STAGE.freeze[1] * HERO_STAGE.scroll

const invQ = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]
const slerpExact = (a: Quat, b: Quat, t: number): Quat => {
  const cos = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], -1, 1)
  const theta = Math.acos(cos)
  if (Math.sin(theta) < 1e-6) {
    return quatNorm(a.map((v, i) => v * (1 - t) + b[i]! * t) as Quat)
  }
  const s = Math.sin(theta)
  const w0 = Math.sin((1 - t) * theta) / s
  const w1 = Math.sin(t * theta) / s
  return [
    a[0] * w0 + b[0] * w1,
    a[1] * w0 + b[1] * w1,
    a[2] * w0 + b[2] * w1,
    a[3] * w0 + b[3] * w1,
  ]
}

const quintic01 = (x: number) => {
  const t = clamp(x, 0, 1)
  return t * t * t * (t * (6 * t - 15) + 10)
}
const heptic01 = (x: number) => {
  const t = clamp(x, 0, 1)
  return t ** 4 * (35 - 84 * t + 70 * t * t - 20 * t ** 3)
}

const quinticHermite = (p0: number, m0: number, c0: number, p1: number, t: number) => {
  const u = clamp(t, 0, 1)
  const u2 = u * u
  const u3 = u2 * u
  const u4 = u3 * u
  const u5 = u4 * u
  return (
    p0 * (1 - 10 * u3 + 15 * u4 - 6 * u5) +
    m0 * (u - 6 * u3 + 8 * u4 - 3 * u5) +
    c0 * (0.5 * u2 - 1.5 * u3 + 1.5 * u4 - 0.5 * u5) +
    p1 * (10 * u3 - 15 * u4 + 6 * u5)
  )
}
const quinticHermiteStep = (u: number) => quinticHermite(0, 0, 0, 1, u)
const tangentOut = (x: number) => {
  const t = clamp(x, 0, 1)
  return -4 * t ** 3 + 7 * t ** 4 - 3 * t ** 5
}
const spinRamp = (u: number) => {
  const t = clamp(u / PASSAGE_FLIGHT.spin, 0, 1)
  return PASSAGE_FLIGHT.spin * (t - (t ** 6 - 3 * t ** 5 + 2.5 * t ** 4))
}

function basisFromNormalUp(front: Vec3, axis: Vec3, side: Vec3): Quat {
  const trace = front[0] + axis[1] + side[2]
  if (trace > 0) {
    const k = 0.5 / Math.sqrt(trace + 1)
    return [
      (axis[2] - side[1]) * k,
      (side[0] - front[2]) * k,
      (front[1] - axis[0]) * k,
      0.25 / k,
    ]
  }
  if (front[0] > axis[1] && front[0] > side[2]) {
    const r = 2 * Math.sqrt(1 + front[0] - axis[1] - side[2])
    return [0.25 * r, (axis[0] + front[1]) / r, (side[0] + front[2]) / r, (axis[2] - side[1]) / r]
  }
  if (axis[1] > side[2]) {
    const r = 2 * Math.sqrt(1 + axis[1] - front[0] - side[2])
    return [(axis[0] + front[1]) / r, 0.25 * r, (axis[2] + side[1]) / r, (side[0] - front[2]) / r]
  }
  const r = 2 * Math.sqrt(1 + side[2] - front[0] - axis[1])
  return [(side[0] + front[2]) / r, (axis[2] + side[1]) / r, 0.25 * r, (front[1] - axis[0]) / r]
}

interface CarouselGeom {
  centre: Vec3
  axis: Vec3
  front: Vec3
  side: Vec3
  radius: number
  count: number
  width: number
}

function makeCarouselGeom(view: { width: number; height: number }, count: number): CarouselGeom {
  const rad = Math.min(CAROUSEL_GEOM.wide * view.width, CAROUSEL_GEOM.high * view.height, FOCAL_LEN / CAROUSEL_GEOM.nearest)
  const q = quatFromEuler(CAROUSEL_GEOM.above, 0, 0)
  return {
    centre: [0, 0, 0],
    axis: quatRotate(q, [0, 1, 0]),
    front: quatRotate(q, [0, 0, 1]),
    side: [1, 0, 0],
    radius: rad,
    count,
    width: (1 - CAROUSEL_GEOM.inner) * rad,
  }
}

const carouselDirAt = (c: CarouselGeom, theta: number): Vec3 => [
  Math.cos(theta) * c.front[0] + Math.sin(theta) * c.side[0],
  Math.cos(theta) * c.front[1] + Math.sin(theta) * c.side[1],
  Math.cos(theta) * c.front[2] + Math.sin(theta) * c.side[2],
]

const carouselTheta = (c: CarouselGeom, slot: number, spin: number) =>
  (2 * Math.PI * slot) / c.count + spin

function carouselSlotPose(c: CarouselGeom, slot: number, spin: number) {
  const dir = carouselDirAt(c, carouselTheta(c, slot, spin))
  const midR = ((1 + CAROUSEL_GEOM.inner) / 2) * c.radius
  return {
    at: [0, 1, 2].map((k) => c.centre[k]! + midR * dir[k]!) as Vec3,
    q: basisFromNormalUp(dir, c.axis, vecCross(dir, c.axis)),
  }
}

function carouselCylCoords(c: CarouselGeom, pos: Vec3) {
  const d: Vec3 = [pos[0] - c.centre[0], pos[1] - c.centre[1], pos[2] - c.centre[2]]
  const up = vecDot(d, c.axis)
  const f = vecDot(d, c.front)
  const s = vecDot(d, c.side)
  return { angle: Math.atan2(s, f), out: Math.hypot(f, s), up }
}

function carouselPoint(c: CarouselGeom, ang: number, out: number, up: number): Vec3 {
  const dir = carouselDirAt(c, ang)
  return [0, 1, 2].map((k) => c.centre[k]! + out * dir[k]! + up * c.axis[k]!) as Vec3
}

function buildCarouselSchedule(count: number) {
  const stepAng = (2 * Math.PI) / count
  const [c0, c1] = HERO_STAGE.carousel
  const slidesN = CAROUSEL_TIMING.slides
  const perCard = (WALL_EXIT_AT - c1) / (count - 1 + slidesN)
  const slideSpan = slidesN * perCard
  const slideEnd = c1 + slideSpan
  const omegaExit = stepAng / perCard
  const rampT = CAROUSEL_TIMING.ramp * (c1 - c0)
  const omegaIn = (2 * Math.PI * CAROUSEL_TIMING.gathers) / (c1 - c0 - rampT / 2)
  const rampPoly = (x: number) => x ** 3 - x ** 4 / 2

  const turn = (u: number): number => {
    if (u <= c0) return 0
    if (u <= c0 + rampT) return omegaIn * rampT * rampPoly((u - c0) / rampT)
    let acc = omegaIn * (rampT / 2 + Math.min(u, c1) - c0 - rampT)
    if (u <= c1) return acc
    acc +=
      omegaIn * (Math.min(u, slideEnd) - c1) +
      (omegaExit - omegaIn) * slideSpan * rampPoly(Math.min(1, (u - c1) / slideSpan))
    if (u <= slideEnd) return acc
    acc += omegaExit * (Math.min(u, WALL_EXIT_AT) - slideEnd)
    if (u <= WALL_EXIT_AT) return acc
    const tail = Math.min(1, (u - WALL_EXIT_AT) / slideSpan)
    return acc + omegaExit * slideSpan * (tail - rampPoly(tail))
  }

  const pace = (u: number) => (turn(u + 1e-6) - turn(u - 1e-6)) / 2e-6
  const times = Array.from(
    { length: count },
    (_, i) => c0 + CAROUSEL_TIMING.still + ((c1 - CAROUSEL_TIMING.comes - c0 - CAROUSEL_TIMING.still) * i) / Math.max(1, count - 1)
  )
  const k0 = Math.round((Math.PI / 2 - turn(slideEnd)) / stepAng)
  const gate = k0 * stepAng + turn(slideEnd)
  const goes = Array.from({ length: count }, (_, i) => (((k0 - i) % count) + count) % count)
  const slides = Array(count).fill(0)
  const lets = Array(count).fill(0)
  for (const [ord, slot] of goes.entries()) {
    slides[slot] = c1 + ord * perCard
    lets[slot] = slideEnd + ord * perCard
  }
  const identityOrder = Array.from({ length: count }, (_, i) => i)
  return assignArrivalTimes({ times, goes, slides, lets, gate, turn, pace }, identityOrder)
}

function assignArrivalTimes(
  base: {
    times: number[]
    goes: number[]
    slides: number[]
    lets: number[]
    gate: number
    turn: (u: number) => number
    pace: (u: number) => number
  },
  order: number[]
) {
  const sets = order.map((idx) => base.times[idx]!)
  return {
    ...base,
    comes: order.map((_, i) => i).sort((a, b) => order[a]! - order[b]!),
    sets,
    seats: sets.map((t) => t + CAROUSEL_TIMING.comes),
  }
}

export const PASSAGE_KEY_BASE = 10000000

function flyToWall(
  thrown: { at: Vec3; velocity: Vec3; curve: Vec3; q: Quat; spin: Vec3 },
  dest: Vec3,
  ground: { middle: Vec3; turn: Quat },
  t: number,
  dur: number,
  cardSize: number,
  seedAngle: number
) {
  const gx = quatRotate(ground.turn, [1, 0, 0])
  const gy = quatRotate(ground.turn, [0, 1, 0])
  const gz = quatRotate(ground.turn, [0, 0, 1])
  const toLocalPos = (p: Vec3): Vec3 => {
    const d: Vec3 = [p[0] - ground.middle[0], p[1] - ground.middle[1], p[2] - ground.middle[2]]
    return [vecDot(d, gx), vecDot(d, gy), vecDot(d, gz)]
  }
  const toLocalVec = (v: Vec3): Vec3 => [vecDot(v, gx), vecDot(v, gy), vecDot(v, gz)]

  const p0 = toLocalPos(thrown.at)
  const p1 = toLocalPos(dest)
  const v0 = toLocalVec(thrown.velocity).map((v) => v * dur) as Vec3
  const c0 = toLocalVec(thrown.curve).map((v) => v * dur * dur) as Vec3
  const overT = t / PASSAGE_FLIGHT.over
  const xy: [number, number] = [
    quinticHermite(p0[0], v0[0] * PASSAGE_FLIGHT.over, c0[0] * PASSAGE_FLIGHT.over * PASSAGE_FLIGHT.over, p1[0], overT),
    quinticHermite(p0[1], v0[1] * PASSAGE_FLIGHT.over, c0[1] * PASSAGE_FLIGHT.over * PASSAGE_FLIGHT.over, p1[1], overT),
  ]

  const liesT = PASSAGE_FLIGHT.lies
  const zMid = p0[2] * PASSAGE_FLIGHT.left
  const zSlope = -zMid / (1 - liesT)
  const z =
    t < liesT
      ? quinticHermite(p0[2], v0[2] * liesT, c0[2] * liesT * liesT, zMid, t / liesT) +
        zSlope * liesT * tangentOut(t / liesT)
      : quinticHermite(zMid, zSlope * (1 - liesT), 0, 0, (t - liesT) / (1 - liesT))

  const floorZ = CLEARANCE + cardSize * 0.5 * Math.sin(PASSAGE_FLIGHT.sway)
  let settleU = 0
  if (zMid > floorZ) {
    let hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (settleU + hi) / 2
      if (zMid * (1 - mid - 4 * mid ** 3 + 7 * mid ** 4 - 3 * mid ** 5) > floorZ) settleU = mid
      else hi = mid
    }
  }
  const stopAt = liesT + (1 - liesT) * settleU
  const swayEnv =
    quinticHermiteStep((t - liesT) / 0.3) * (1 - quinticHermiteStep((t - stopAt + 0.25) / 0.25))
  const wavePhase = 2 * Math.PI * PASSAGE_FLIGHT.swings * t + seedAngle
  const pathAng = Math.atan2(p1[1] - p0[1], p1[0] - p0[0])
  const perp = [-Math.sin(pathAng), Math.cos(pathAng)] as const
  const drift = PASSAGE_FLIGHT.drift * cardSize * swayEnv * Math.sin(wavePhase)

  const worldAt: Vec3 = [0, 1, 2].map(
    (k) => ground.middle[k]! + gx[k]! * (xy[0] + perp[0] * drift) + gy[k]! * (xy[1] + perp[1] * drift) + gz[k]! * z
  ) as Vec3

  const spinAt = (s: number) => quatFromAxisAngleVec(thrown.spin.map((w) => w * dur * s) as Vec3)
  const qPostSpin = quatMul(spinAt(spinRamp(1)), thrown.q)
  const qAlign = quatMul(ground.turn, invQ(qPostSpin))
  const qRockAxis = [0, 1, 2].map((k) => gx[k]! * perp[1] - gy[k]! * perp[0]) as Vec3
  const qRock = quatFromAxisAngleVec(qRockAxis.map((v) => v * PASSAGE_FLIGHT.sway * swayEnv * Math.cos(wavePhase)) as Vec3)

  return {
    at: worldAt,
    q: quatMul(qRock, quatMul(slerpExact(STILL_ID, qAlign, quinticHermiteStep(t / liesT)), quatMul(spinAt(spinRamp(t)), thrown.q))),
    over: quinticHermiteStep(overT),
  }
}

export function createPassageEngine(opts: {
  aspects: number[]
  count: number
  still?: boolean
  fed?: boolean
  budget?: number
}) {
  let frame = { width: 1, height: 1 }
  const hero = createHeroSim({ frame, aspects: opts.aspects, count: opts.count })
  const shapeOf = (p: number) => aspectShape(opts.aspects[p]!)

  let wall: WallLayout | null = null
  let wallBox: Rect | null = null
  const rowOffsets: number[] = []
  const lastCards = new Map<number, CardPose>()
  let plan: ReturnType<typeof makePlan> | null = null
  let progress = 0
  let cutRect: Rect | null = null
  let airs = new Map<number, AirState>()
  let depthGraph: DepthGraph = EMPTY_GRAPH
  let precomp: { steps: Array<{ last: DepthGraph | Float64Array; airs: Map<number, AirState> | Float64Array }>; done: boolean } | null = null
  let castGen = 0
  let cacheRound: [number, number, number, number] | null = null
  let wasPrecomp = false
  let fadeState: { from: Map<number, AirState>; at: number } | null = null
  let castInputSnapshot: { poses: RawSimCard[]; slid: number } | null = null

  const heroCardH = () => heroCardSize(frame)
  const projectPt = (p: Vec3): [number, number] => {
    const d = Math.max(1, FOCAL_LEN - p[2])
    return [(FOCAL_LEN * p[0]) / d, (-FOCAL_LEN * p[1]) / d]
  }
  const centerDelta = (r: Rect): [number, number] => [
    r.left + r.width / 2 - frame.width / 2,
    r.top + r.height / 2 - frame.height / 2,
  ]

  const wallCardPose = (slotIdx: number, offs = rowOffsets): CardPose | null => {
    if (!wall || !wallBox) return null
    const slot = wall.slots[slotIdx]!
    const { at, q } = slotPose3D(wall, slot, offs)
    return {
      ...makeBasePose(WALL_KEY_BASE + slotIdx, slot.picture, at, slot.over ? quatMul(q, FLIP_Y_Q) : q, wall.size),
      corner: WALL_CONF.corner,
    }
  }

  const carouselCardPose = (c: CarouselGeom, slot: number, key: number, pic: number, spin: number, flip = false): CardPose => {
    const { at, q } = carouselSlotPose(c, slot, spin)
    return {
      ...makeBasePose(key, pic, at, flip ? quatMul(q, FLIP_Y_Q) : q, c.width / shapeOf(pic)[0]),
      corner: WALL_CONF.corner,
    }
  }

  const radialDist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1])

  function makePlan(rawPoses: RawSimCard[]) {
    const hSize = heroCardH()
    const flying = rawPoses
      .filter((p) => !p.wrapped || p.s + hSize / 2 > 0)
      .map((p) => poseFromSimCard(p, hSize))

    const visibleSlots = wall ? wall.slots.flatMap((s, i) => (wallSlotVisible(wall!, s, rowOffsets) ? [i] : [])) : []
    const count = Math.max(2, flying.length, visibleSlots.length)
    const carousel = makeCarouselGeom(frame, count)
    const baseSched = buildCarouselSchedule(count)

    const gateDir = carouselDirAt(carousel, baseSched.gate)
    const gateTan: Vec3 = [
      -Math.sin(baseSched.gate) * carousel.front[0] + Math.cos(baseSched.gate) * carousel.side[0],
      -Math.sin(baseSched.gate) * carousel.front[1] + Math.cos(baseSched.gate) * carousel.side[1],
      -Math.sin(baseSched.gate) * carousel.front[2] + Math.cos(baseSched.gate) * carousel.side[2],
    ]
    const gateR = carousel.radius * (1 + CAROUSEL_TIMING.past) + carousel.width / 2 + CLEARANCE
    const gateOmega = baseSched.pace(baseSched.lets[baseSched.goes[Math.min(1, count - 1)]!]!)
    const thrown = {
      at: [0, 1, 2].map((k) => carousel.centre[k]! + gateR * gateDir[k]!) as Vec3,
      velocity: gateTan.map((v) => v * gateR * gateOmega) as Vec3,
      curve: gateDir.map((v) => -v * gateR * gateOmega * gateOmega) as Vec3,
      q: basisFromNormalUp(gateDir, carousel.axis, vecCross(gateDir, carousel.axis)),
      spin: carousel.axis.map((v) => v * gateOmega) as Vec3,
    }

    const toWallXY = (p: Vec3): [number, number] => {
      const d: Vec3 = [0, 1, 2].map((k) => p[k]! - wall!.middle[k]!) as Vec3
      return [vecDot(d, quatRotate(wall!.turn, [1, 0, 0])), vecDot(d, quatRotate(wall!.turn, [0, 1, 0]))]
    }
    const visPts = wall ? visibleSlots.map((idx) => toWallXY(slotPose3D(wall!, wall!.slots[idx]!, rowOffsets).at)) : []
    const visCenter = wall ? toWallXY(thrown.at) : ([0, 0] as [number, number])
    const sortedVis = wall
      ? (() => {
          const rs = visPts.map((pt) => radialDist(pt, visCenter))
          const maxR = Math.max(...rs)
          const ringOf = (i: number) => Math.floor((maxR - rs[i]!) / (0.9 * wall!.rise))
          const angOf = (i: number) => Math.atan2(visPts[i]![1] - visCenter[1], visPts[i]![0] - visCenter[0])
          return visibleSlots
            .map((_, i) => i)
            .sort((a, b) => ringOf(a) - ringOf(b) || (ringOf(a) % 2 ? -1 : 1) * (angOf(a) - angOf(b)) || a - b)
            .map((i) => visibleSlots[i]!)
        })()
      : []

    if (wall && sortedVis.length < count) {
      const seen = new Set(sortedVis)
      const projSlot = (idx: number) => projectWallPoint(slotPose3D(wall!, wall!.slots[idx]!, rowOffsets).at)
      const extra = wall.slots
        .map((_, idx) => idx)
        .filter((idx) => !seen.has(idx))
        .sort((a, b) => Math.hypot(...projSlot(a)) - Math.hypot(...projSlot(b)))
      sortedVis.push(...extra.slice(0, count - sortedVis.length))
    }

    const lands = Array(count).fill(-1)
    for (const [ord, slot] of baseSched.goes.entries()) lands[slot] = sortedVis[ord] ?? -1

    const slotNeighbors = wall
      ? wall.slots.map((s, idx) =>
          wall!.slots.flatMap((o, j) => {
            if (j === idx) return []
            const rA = wall!.rows[s.row]!
            const rB = wall!.rows[o.row]!
            if (rA.r === rB.r) {
              const dk = (((o.k - s.k) % rA.count) + rA.count) % rA.count
              return dk === 1 || dk === rA.count - 1 ? [j] : []
            }
            return Math.abs(rA.r - rB.r) === 1 &&
              Math.abs(slotLocalX(wall!, s, rowOffsets) - slotLocalX(wall!, o, rowOffsets)) < wall!.pitch
              ? [j]
              : []
          })
        )
      : []

    const landMap = new Map<number, number>()
    lands.forEach((wIdx, cSlot) => {
      if (wIdx >= 0) landMap.set(wIdx, cSlot)
    })

    const ringNeighbors = (cSlot: number) => [
      (cSlot + count - 1) % count,
      (cSlot + 1) % count,
      ...(lands[cSlot]! >= 0 ? slotNeighbors[lands[cSlot]!]!.flatMap((wIdx) => landMap.get(wIdx) ?? []) : []),
    ]

    const ringMidR = ((1 + CAROUSEL_GEOM.inner) / 2) * carousel.radius
    const clearRadius = (pic: number) => {
      const [sw, sh] = shapeOf(pic)
      const halfDiag = ((carousel.width / sw) * Math.hypot(sw, sh)) / 2 + CLEARANCE
      return Math.max(carousel.radius + halfDiag, halfDiag / Math.sin((4 * Math.PI) / count))
    }

    const latchFor = (out: number, clr: number) => {
      const target = (Math.max(out, clr) - clr) / (Math.max(out, clr) - ringMidR)
      let lo = 0
      let hi = 1
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2
        if (heptic01(mid) < target) lo = mid
        else hi = mid
      }
      return hi
    }

    const travelErr = (c: CarouselGeom, sched: typeof baseSched, cSlot: number, ang: number, tStart: number, latch: number) => {
      const dTheta = carouselTheta(c, cSlot, sched.turn(tStart)) - ang
      const endU = tStart + latch * CAROUSEL_TIMING.comes
      return {
        by: Math.atan2(Math.sin(dTheta), Math.cos(dTheta)) + sched.turn(endU) - sched.turn(tStart),
        goes: sched.pace(endU) * CAROUSEL_TIMING.comes * latch,
      }
    }

    const cyls = flying.map((f) => carouselCylCoords(carousel, f.at))
    const latches = flying.map((f, i) => Math.max(latchFor(cyls[i]!.out, clearRadius(f.picture)), GATE_LATCH))
    const byAngle = flying.map((_, i) => i).sort((a, b) => cyls[b]!.angle - cyls[a]!.angle)
    let gapIdx = 0
    for (let i = 0; i < byAngle.length; i++) {
      const gap = (idx: number) =>
        ((((cyls[byAngle[idx]!]!.angle - cyls[byAngle[(idx + 1) % byAngle.length]!]!.angle) % (2 * Math.PI)) +
          2 * Math.PI) %
          (2 * Math.PI))
      if (gap(i) > gap(gapIdx)) gapIdx = i
    }
    const orderedFly = byAngle.map((_, i) => byAngle[(gapIdx + 1 + i) % byAngle.length]!)

    const slotCard: Array<CardPose | null> = Array(count).fill(null)
    const slotOrder = Array(count).fill(-1)
    let lastOrd = -1
    const canSlideBefore = (slot: number, ord: number) =>
      baseSched.times[ord]! + CAROUSEL_TIMING.comes <= baseSched.slides[slot]! - CAROUSEL_TIMING.rests

    for (const [k, fIdx] of orderedFly.entries()) {
      const ideal = Math.round((k * (count - 1)) / Math.max(1, orderedFly.length - 1))
      const lo = Math.max(lastOrd + 1, ideal - 1)
      const hi = Math.min(count - (orderedFly.length - k), ideal + 1)
      let best = { cost: Infinity, j: -1, q: -1 }

      for (const strictness of [2, 1, 0]) {
        for (let q = lo; q <= Math.max(lo, hi); q++) {
          for (let j = 0; j < count; j++) {
            if (slotCard[j]) continue
            if (strictness > 0 && !canSlideBefore(j, q)) continue
            if (strictness > 1 && ringNeighbors(j).some((nb) => nb !== j && slotCard[nb]?.picture === flying[fIdx]!.picture))
              continue
            const { by, goes } = travelErr(carousel, baseSched, j, cyls[fIdx]!.angle, baseSched.times[q]!, latches[fIdx]!)
            const cost = Math.abs(by - goes / 2) + GAP_WEIGHT * Math.max(0, 0.4 * goes - by) + Math.max(0, by - goes / 2)
            if (cost < best.cost) best = { cost, j, q }
          }
        }
        if (best.j >= 0) break
      }
      slotCard[best.j] = flying[fIdx]!
      slotOrder[best.j] = best.q
      lastOrd = best.q
    }

    const usedOrds = new Set(slotOrder.filter((v) => v >= 0))
    for (let ord = count - 1; ord >= 0; ord--) {
      if (usedOrds.has(ord)) continue
      let nearSlot = -1
      for (let s = 0; s < count; s++) {
        if (slotCard[s] && (nearSlot < 0 || Math.abs(slotOrder[s]! - ord) < Math.abs(slotOrder[nearSlot]! - ord)))
          nearSlot = s
      }
      const oppositeAng = nearSlot >= 0 ? carouselTheta(carousel, nearSlot, baseSched.turn(baseSched.times[ord]!)) + Math.PI : 0
      let pick = -1
      let bestAngDiff = Infinity
      for (const checkSlide of [true, false]) {
        for (let j = 0; j < count; j++) {
          if (slotCard[j] || slotOrder[j]! >= 0 || (checkSlide && !canSlideBefore(j, ord))) continue
          const diff = carouselTheta(carousel, j, baseSched.turn(baseSched.times[ord]!)) - oppositeAng
          const d = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)))
          if (d < bestAngDiff) {
            pick = j
            bestAngDiff = d
          }
        }
        if (pick >= 0) break
      }
      slotOrder[pick] = ord
    }

    const sched = assignArrivalTimes(baseSched, slotOrder)
    const keys = slotCard.map((c, i) => c?.key ?? PASSAGE_KEY_BASE + i)
    const flipped = slotCard.map((c, i) => {
      if (!c) return false
      const targetQ = carouselSlotPose(carousel, i, sched.turn(sched.sets[i]!)).q
      const err = (q: Quat) => {
        const d = quatMul(invQ(q), c.q)
        return Math.hypot(d[0], d[1])
      }
      return err(quatMul(targetQ, FLIP_Y_Q)) < err(targetQ)
    })

    const parityPool = (layout: WallLayout, wIdx: number) => {
      const all = opts.aspects.map((_, i) => i)
      if (all.length < 6) return all
      const par = ((layout.rows[layout.slots[wIdx]!.row]!.r % 2) + 2) % 2
      return all.filter((v) => v % 2 === par)
    }

    const fillDistinct = (cur: number[], neighbors: number[][], pools: number[][]): number[] => {
      const out = [...cur]
      const nPicts = opts.aspects.length
      const used = Array(nPicts).fill(0)
      for (const p of cur) if (p >= 0) used[p]++
      const all = Array.from({ length: nPicts }, (_, i) => i)
      for (const [idx, v] of cur.entries()) {
        if (v >= 0) continue
        const bad = new Set((neighbors[idx] ?? []).map((n) => out[n]!).filter((p) => p >= 0))
        const clean = all.filter((p) => !bad.has(p))
        const pref = clean.filter((p) => (pools[idx] ?? all).includes(p))
        const cands = pref.length ? pref : clean.length ? clean : all
        let best = cands[0]!
        for (const c of cands) if (used[c]! < used[best]!) best = c
        out[idx] = best
        used[best]!++
      }
      return out
    }

    const pictures = Array(count).fill(0)
    const ringOrderInv = Array(count)
    sched.goes.forEach((slot, ord) => {
      ringOrderInv[slot] = ord
    })
    const filledGo = fillDistinct(
      sched.goes.map((slot) => slotCard[slot]?.picture ?? -1),
      sched.goes.map((slot) => ringNeighbors(slot).map((nb) => ringOrderInv[nb]!)),
      sched.goes.map((slot) => (wall && lands[slot]! >= 0 ? parityPool(wall, lands[slot]!) : []))
    )
    sched.goes.forEach((slot, ord) => {
      pictures[slot] = filledGo[ord]!
    })

    if (wall) {
      for (const s of wall.slots) s.over = false
      lands.forEach((wIdx, cSlot) => {
        if (wIdx >= 0) {
          wall!.slots[wIdx]!.picture = pictures[cSlot]!
          wall!.slots[wIdx]!.over = flipped[cSlot]!
        }
      })
      const placed = new Set(lands)
      const filledWall = fillDistinct(
        wall.slots.map((s, idx) => (placed.has(idx) ? s.picture : -1)),
        slotNeighbors,
        wall.slots.map((_, idx) => parityPool(wall!, idx))
      )
      wall.slots.forEach((s, idx) => {
        s.picture = filledWall[idx]!
      })
    }

    const buildOffscreenDoor = (slot: number) => {
      const dest = carouselCardPose(carousel, slot, keys[slot]!, pictures[slot]!, sched.turn(sched.sets[slot]!))
      const dz = FOCAL_LEN - dest.at[2]
      const corners = cardQuadCorners({ ...dest, at: [0, 0, 0] }, ...shapeOf(dest.picture))
      const insideView = (at: Vec3) =>
        corners.some((pt) => {
          const [sx, sy] = projectPt([at[0] + pt[0], at[1] + pt[1], at[2] + pt[2]])
          return Math.abs(sx) < frame.width / 2 && Math.abs(sy) < frame.height / 2
        })

      const posAtRay = (ang: number) => {
        const [ca, sa] = [Math.cos(ang), Math.sin(ang)]
        const edge = Math.min(
          frame.width / 2 / Math.max(1e-6, Math.abs(ca)),
          frame.height / 2 / Math.max(1e-6, Math.abs(sa))
        )
        const atDist = (d: number): Vec3 => [(ca * d * dz) / FOCAL_LEN, (-sa * d * dz) / FOCAL_LEN, dest.at[2]]
        let d = edge + CLEARANCE
        while (insideView(atDist(d))) d += CLEARANCE
        return { ...dest, at: atDist(d + CLEARANCE) }
      }

      const clr = clearRadius(pictures[slot]!)
      const memo = new Map<number, number>()
      const costAng = (ang: number) => {
        const hit = memo.get(ang)
        if (hit !== undefined) return hit
        const cyl = carouselCylCoords(carousel, posAtRay(ang).at)
        const lt = Math.max(latchFor(cyl.out, clr), GATE_LATCH)
        const { by, goes } = travelErr(carousel, sched, slot, cyl.angle, sched.sets[slot]!, lt)
        const raw = by - goes / 2
        const res = Math.atan2(Math.sin(raw), Math.cos(raw))
        memo.set(ang, res)
        return res
      }

      let bestAng = 0
      for (let i = 1; i < 72; i++) {
        const a = (2 * Math.PI * i) / 72
        if (Math.abs(costAng(a)) < Math.abs(costAng(bestAng))) bestAng = a
      }
      const opp = [bestAng - (2 * Math.PI) / 72, bestAng + (2 * Math.PI) / 72].find(
        (a) => Math.sign(costAng(a)) !== Math.sign(costAng(bestAng))
      )
      if (opp === undefined) return posAtRay(bestAng)
      let [lo, hi] = [bestAng, opp]
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2
        if (Math.sign(costAng(mid)) === Math.sign(costAng(lo))) lo = mid
        else hi = mid
      }
      return posAtRay((lo + hi) / 2)
    }

    const from: CardPose[] = []
    const start: Array<{ angle: number; out: number; up: number; wrap: number }> = []
    const clear: number[] = []
    const latch: number[] = []

    const registerFrom = (slot: number, pose: CardPose) => {
      from[slot] = pose
      const cyl = carouselCylCoords(carousel, pose.at)
      const sTheta = carouselTheta(carousel, slot, sched.turn(sched.sets[slot]!))
      start[slot] = { ...cyl, wrap: Math.round((sTheta - cyl.angle) / (2 * Math.PI)) }
      clear[slot] = clearRadius(pose.picture)
      latch[slot] = latchFor(cyl.out, clear[slot]!)
    }

    slotCard.forEach((c, slot) => {
      if (c) registerFrom(slot, c)
    })

    const placed = new Set(lands)
    return {
      carousel,
      schedule: sched,
      keys,
      pictures,
      from,
      start,
      clear,
      latch,
      door: (slot: number) => {
        if (!from[slot]) registerFrom(slot, buildOffscreenDoor(slot))
      },
      lands,
      over: flipped,
      thrown,
      ground: wall ? { middle: wall.middle, turn: wall.turn } : { middle: [0, 0, 0] as Vec3, turn: STILL_ID },
      rest: (wall?.slots ?? []).flatMap((_, idx) => (placed.has(idx) ? [] : [idx])),
      wall,
    }
  }

  const cardStart = (p: ReturnType<typeof makePlan>, slot: number, forceOwn = false) =>
    (p.keys[slot]! < PASSAGE_KEY_BASE && !forceOwn ? lastCards.get(p.keys[slot]!) : undefined) ?? p.from[slot]!

  const evalJoin = (p: ReturnType<typeof makePlan>, slot: number, goal: CardPose, u: number, clock: number, forceOwn = false): CardPose => {
    p.door(slot)
    const src = cardStart(p, slot, forceOwn)
    const srcAt = p.from[slot]!.at
    const rem = 1 - heptic01(u)
    const latchT = Math.max(p.latch[slot]!, GATE_LATCH)
    const latchEase = heptic01(u / latchT)
    const sched = p.schedule
    const slotQ = carouselSlotPose(p.carousel, slot, sched.turn(sched.sets[slot]!)).q
    const flipQ = p.over[slot] ? quatMul(slotQ, FLIP_Y_Q) : slotQ
    const relQ = quatMul(invQ(flipQ), src.q)
    const rollQ = Math.hypot(relQ[2], relQ[3]) > 1e-6 ? quatNorm([0, 0, relQ[2], relQ[3]]) : STILL_ID
    const tiltQRaw = quatMul(relQ, invQ(rollQ))
    const tiltQ: Quat = tiltQRaw[3] < 0 ? (tiltQRaw.map((v) => -v) as Quat) : tiltQRaw
    const rollAng = 2 * Math.atan2(rollQ[2], rollQ[3])
    const rollRem = Math.atan2(Math.sin(rollAng), Math.cos(rollAng)) * (1 - heptic01(u))
    const spinRem = sched.turn(clock) - sched.turn(sched.sets[slot]!)

    const st = p.start[slot]!
    const clr = p.clear[slot]!
    const origLatch = p.latch[slot]!
    const t0 = sched.sets[slot]!
    const span = sched.seats[slot]! - t0
    let ang = carouselTheta(p.carousel, slot, sched.turn(clock))
    if (u < latchT) {
      const k = u / latchT
      const hitT = t0 + latchT * span
      const eps = 1e-4
      const p1 = carouselTheta(p.carousel, slot, sched.turn(hitT))
      const m1 = sched.pace(hitT) * span * latchT
      const c1 = ((sched.pace(hitT + eps) - sched.pace(hitT - eps)) / (2 * eps)) * (span * latchT) ** 2
      const a0 = st.angle + 2 * Math.PI * st.wrap
      ang =
        a0 +
        (p1 - a0) * (10 * k ** 3 - 15 * k ** 4 + 6 * k ** 5) +
        m1 * (-4 * k ** 3 + 7 * k ** 4 - 3 * k ** 5) +
        c1 * (0.5 * k ** 3 - k ** 4 + 0.5 * k ** 5)
    }
    const pow = st.out > clr && origLatch > 0 && origLatch < latchT ? Math.log(origLatch) / Math.log(latchT) : 1
    const rad = lerp(st.out, ringMidR(p.carousel), heptic01(u ** pow))
    const pathPos = carouselPoint(p.carousel, ang, rad, lerp(st.up, 0, heptic01(u)))

    return {
      ...lerpPose(src, goal, heptic01(u)),
      at: pathPos.map((v, k) => v + (src.at[k]! - srcAt[k]!) * rem) as Vec3,
      q: quatMul(
        quatFromAxisAngleVec(p.carousel.axis.map((v) => v * spinRem * latchEase) as Vec3),
        quatMul(flipQ, quatMul(slerpExact(tiltQ, STILL_ID, latchEase), quatFromAxisAngleVec([0, 0, rollRem])))
      ),
    }
  }

  const ringMidR = (c: CarouselGeom) => ((1 + CAROUSEL_GEOM.inner) / 2) * c.radius

  const evalSlideOut = (p: ReturnType<typeof makePlan>, slot: number, goal: CardPose, u: number, clock: number): CardPose => {
    const r0 = ringMidR(p.carousel)
    const r1 = p.carousel.radius * (1 + CAROUSEL_TIMING.past) + p.carousel.width / 2 + CLEARANCE
    const rad = lerp(r0, r1, quintic01(u))
    const dir = carouselDirAt(p.carousel, carouselTheta(p.carousel, slot, p.schedule.turn(clock)))
    return {
      ...goal,
      at: [0, 1, 2].map((k) => p.carousel.centre[k]! + rad * dir[k]!) as Vec3,
    }
  }

  const evalFlyToWall = (p: ReturnType<typeof makePlan>, slot: number, src: CardPose, dst: CardPose, t: number): CardPose => {
    const sz = lerp(src.size, dst.size, quinticHermiteStep(t / PASSAGE_FLIGHT.over))
    const f = flyToWall(p.thrown, dst.at, p.ground, t, HERO_STAGE.fly, sz, 2.4 * slot)
    return {
      ...src,
      at: f.at,
      q: p.over[slot] ? quatMul(f.q, FLIP_Y_Q) : f.q,
      size: sz,
      corner: lerp(src.corner, dst.corner, f.over),
    }
  }

  const listAt = (pCoord = progress, offs = rowOffsets, forceOwn = false) => {
    if (!plan) {
      return hero.poses().map((raw) => {
        const card = poseFromSimCard(raw, heroCardH())
        return { card, goal: card } as { card: CardPose; goal: CardPose; twin?: number }
      })
    }
    const p = plan
    const sched = p.schedule
    const spin = sched.turn(pCoord)
    const out: Array<{ card: CardPose; goal: CardPose; twin?: number }> = []

    for (const [slot, key] of p.keys.entries()) {
      const cGoal = carouselCardPose(p.carousel, slot, key, p.pictures[slot]!, spin, p.over[slot])
      const wGoal = p.lands[slot]! >= 0 ? wallCardPose(p.lands[slot]!, offs) : null

      if (pCoord <= sched.sets[slot]!) {
        if (key < PASSAGE_KEY_BASE) out.push({ card: cardStart(p, slot, forceOwn), goal: cGoal })
      } else if (pCoord < sched.seats[slot]!) {
        out.push({
          card: evalJoin(p, slot, cGoal, (pCoord - sched.sets[slot]!) / (sched.seats[slot]! - sched.sets[slot]!), pCoord, forceOwn),
          goal: cGoal,
        })
      } else if (!wGoal || pCoord <= sched.slides[slot]!) {
        out.push({ card: cGoal, goal: cGoal })
      } else if (pCoord < sched.lets[slot]!) {
        out.push({
          card: evalSlideOut(p, slot, cGoal, (pCoord - sched.slides[slot]!) / (sched.lets[slot]! - sched.slides[slot]!), pCoord),
          goal: wGoal,
        })
      } else {
        const flyU = (pCoord - sched.lets[slot]!) / HERO_STAGE.fly
        if (flyU >= 1) {
          out.push({ card: wGoal, goal: wGoal, twin: key })
        } else {
          out.push({ card: evalFlyToWall(p, slot, cGoal, wGoal, flyU), goal: wGoal, twin: wGoal.key })
        }
      }
    }

    const clip = +(pCoord >= HERO_STAGE.carousel[1])
    const items = out.map((x) => ({ ...x, card: { ...x.card, clip } }))
    for (const slot of p.rest) {
      const wGoal = wallCardPose(slot, offs)
      if (wGoal && wall && wallSlotVisible(wall, wall.slots[slot]!, offs)) {
        items.push({ card: { ...wGoal, clip: 2 }, goal: wGoal })
      }
    }
    return items
  }

  const shownBounds = (pCoord = progress): Array<[number, number]> => {
    const t = linearBand(pCoord, HERO_STAGE.land)
    const zoom = 1 + (WALL_CONF.lens - 1) * t
    const [dx, dy] = wallBox ? centerDelta(wallBox) : [0, 0]
    return (
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const
    ).map(([sx, sy]) => [((sx * frame.width) / 2 - dx * t) / zoom, ((sy * frame.height) / 2 - dy * t) / zoom])
  }

  const sortItems = (items: Array<{ card: CardPose; goal: CardPose; twin?: number }>, prev: DepthGraph, pCoord = progress) => {
    const alias = new Map<number, number>()
    for (const { card, twin } of items) {
      if (twin !== undefined && !prev.ranks.has(card.key) && prev.ranks.has(twin)) {
        alias.set(twin, card.key)
      }
    }
    return sortDepthGraph(
      items.map(({ card, goal }) => {
        const cPts = cardQuadCorners(card, ...shapeOf(card.picture))
        const gPts = cardQuadCorners(goal, ...shapeOf(goal.picture))
        return {
          key: card.key,
          corners: cPts,
          seen: cPts.map(projectPt),
          depth: FOCAL_LEN - card.at[2],
          goal: { corners: gPts, seen: gPts.map(projectPt), depth: FOCAL_LEN - goal.at[2] },
        }
      }),
      [0, 0, FOCAL_LEN],
      remapGraphKeys(prev, alias),
      false,
      shownBounds(pCoord)
    )
  }

  const paintSort = (items: Array<{ card: CardPose; goal: CardPose; twin?: number }>, prev = depthGraph) => {
    const res = sortItems(items, prev)
    depthGraph = res.last
    return res.order.map((idx) => items[idx]!.card)
  }

  const syncWallBox = (box: Rect | null) => {
    wallBox = box
    if (box && (!wall || Math.abs(wall.width - box.width) >= 0.5 || Math.abs(wall.height - box.height) >= 0.5)) {
      wall = buildWallGrid(box.width, box.height, opts.aspects.length)
      rowOffsets.length = 0
    }
  }

  const cardExtent = (list: CardPose[]): [number, number, number, number] => {
    const pts = list.flatMap((c) => cardQuadCorners(c, ...shapeOf(c.picture)).map(projectPt))
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  }

  const computeCut = (box: Rect, cardsList: CardPose[]): Rect => {
    const [mStart] = HERO_STAGE.mask
    if (progress > mStart && !cacheRound) {
      cacheRound = cardExtent(listAt(mStart, []).map((x) => x.card))
    }
    const [lx, ty, rx, by] = progress > mStart ? cacheRound! : cardExtent(cardsList)
    const landT = linearBand(progress, HERO_STAGE.land)
    const zoom = 1 + (WALL_CONF.lens - 1) * landT
    const [dx, dy] = centerDelta(box)
    const l = Math.min(box.left, frame.width / 2 + lx * zoom + dx * landT)
    const t = Math.min(box.top, frame.height / 2 + ty * zoom + dy * landT)
    const r = Math.max(box.left + box.width, frame.width / 2 + rx * zoom + dx * landT)
    const b = Math.max(box.top + box.height, frame.height / 2 + by * zoom + dy * landT)
    const m = linearBand(progress, HERO_STAGE.mask)
    return {
      left: lerp(l, box.left, m),
      top: lerp(t, box.top, m),
      width: lerp(r - l, box.width, m),
      height: lerp(b - t, box.height, m),
    }
  }

  const resolveHeightCoord = (s: { progress: number; slide?: number; heights?: number }) => {
    if (s.heights !== undefined) return s.heights
    if (s.progress < 1) return s.progress * HERO_STAGE.scroll
    const targetSlide = s.slide ?? 0
    let lo = HERO_STAGE.scroll
    let hi = HERO_LAND_RANGE[1]
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (evaluateMainTimeline(mid).slide < targetSlide) lo = mid
      else hi = mid
    }
    return hi
  }

  const evalPrecompFrame = (heightsU: number) => {
    const { progress: pCoord, slide } = evaluateMainTimeline(heightsU)
    const offs: number[] = []
    if (wall) slideWallRows(wall, offs, opts.still ? 0 : slide)
    return { p: pCoord, list: listAt(pCoord, offs, true) }
  }

  const stepPrecomp = () => {
    const steps = precomp!.steps
    const idx = steps.length
    const u = FREEZE_END_U + idx / HERO_IDLE_SPEC.steps
    const { p, list } = evalPrecompFrame(u)
    const prevAir = idx
      ? steps[idx - 1]!.airs instanceof Float64Array
        ? (steps[idx - 1]!.airs = decodeAirMap(steps[idx - 1]!.airs as Float64Array))
        : (steps[idx - 1]!.airs as Map<number, AirState>)
      : new Map<number, AirState>()
    const dt = idx ? 1 / HERO_IDLE_SPEC.steps / HERO_IDLE_SPEC.pace : 0
    const nextAir = new Map<number, AirState>()
    const nextList = list.map((item) => {
      const a = prevAir.get(item.card.key) ?? (item.twin === undefined ? undefined : prevAir.get(item.twin))
      const [c, airOut] = mergeCardAndAir(
        item.card,
        { ...stepMotionAir(a, item.card.at, item.card.q, dt), line: a?.line, aim: a?.aim },
        dt
      )
      nextAir.set(item.card.key, airOut)
      return { ...item, card: c }
    })
    const prevGraph = idx
      ? steps[idx - 1]!.last instanceof Float64Array
        ? (steps[idx - 1]!.last = decodeDepthGraph(steps[idx - 1]!.last as Float64Array))
        : (steps[idx - 1]!.last as DepthGraph)
      : EMPTY_GRAPH
    steps.push({ last: sortItems(nextList, prevGraph, p).last, airs: nextAir })
    const quiet = [...nextAir.values()].every((v) => Math.abs(v.bend) < 0.001 && v.flutter < 1e-4)
    if (u >= HERO_LAND_RANGE[1] + 1 || (u >= HERO_LAND_RANGE[1] && quiet)) {
      precomp!.done = true
    }
  }

  const blendAirPair = (a: AirState, b: AirState, t: number): AirState => ({
    ...a,
    bend: lerp(a.bend, b.bend, t),
    axis: a.axis + wrapAxis(b.axis - a.axis) * t,
    flutter: lerp(a.flutter, b.flutter, t),
    phase: lerp(a.phase, b.phase, t),
    line: a.line === undefined || b.line === undefined ? a.line ?? b.line : a.line + wrapAxis(b.line - a.line) * t,
    aim: a.aim === undefined || b.aim === undefined ? a.aim ?? b.aim : a.aim + wrapAxis(b.aim - a.aim) * t,
  })

  const lerpAirMap = (a: Map<number, AirState>, b: Map<number, AirState>, t: number) => {
    const rest = (s: AirState): AirState => ({ ...s, bend: 0, flutter: 0 })
    const out = new Map<number, AirState>()
    for (const [k, s] of b) out.set(k, blendAirPair(a.get(k) ?? rest(s), s, t))
    for (const [k, s] of a) if (!b.has(k)) out.set(k, blendAirPair(s, rest(s), t))
    return out
  }

  const getStepAir = (heightsU: number): Map<number, AirState> => {
    const steps = precomp!.steps
    const fIdx = Math.max(0, (heightsU - FREEZE_END_U) * HERO_IDLE_SPEC.steps)
    const maxIdx = steps.length - 1
    const getAt = (idx: number) => {
      const s = steps[idx]!
      if (s.airs instanceof Float64Array) s.airs = decodeAirMap(s.airs)
      return s.airs
    }
    if (fIdx >= maxIdx) return getAt(maxIdx)
    const i = Math.floor(fIdx)
    const a = getAt(i)
    const b = getAt(i + 1)
    const out = new Map<number, AirState>()
    for (const [k, sa] of a) {
      const sb = b.get(k)
      out.set(k, sb ? blendAirPair(sa, sb, fIdx - i) : sa)
    }
    for (const [k, sb] of b) if (!a.has(k)) out.set(k, sb)
    return out
  }

  const getStepGraph = (heightsU: number): DepthGraph => {
    const steps = precomp!.steps
    const idx = clamp(Math.floor((heightsU - FREEZE_END_U) * HERO_IDLE_SPEC.steps + 1e-9), 0, steps.length - 1)
    const s = steps[idx]!
    if (s.last instanceof Float64Array) s.last = decodeDepthGraph(s.last)
    return s.last
  }

  const applyAirMap = (items: ReturnType<typeof listAt>, map: Map<number, AirState>) =>
    items.map((item) => {
      const s = map.get(item.card.key) ?? (item.twin === undefined ? undefined : map.get(item.twin))
      return s ? { ...item, card: mergeCardAndAir(item.card, s, 0)[0] } : item
    })

  const lensAt = (pCoord: number): CardLens => {
    const t = linearBand(pCoord, HERO_STAGE.land)
    const [dx, dy] = wallBox ? centerDelta(wallBox) : [0, 0]
    return { zoom: 1 + (WALL_CONF.lens - 1) * t, shift: [dx * t, dy * t] }
  }

  return {
    world: hero,
    get progress() {
      return progress
    },
    get box() {
      return wallBox
    },
    get wall() {
      return wall
    },
    get cut() {
      return cutRect
    },
    shown: shownBounds,
    get frame() {
      return frame
    },
    middle: (): [number, number] => (wallBox ? centerDelta(wallBox) : [0, 0]),
    shapeOf,
    lensAt,
    get castInput() {
      return castInputSnapshot
    },
    castFrom(rawPoses: RawSimCard[], box: Rect | null, slid: number) {
      syncWallBox(box)
      if (wall) slideWallRows(wall, rowOffsets, opts.still ? 0 : slid)
      plan = makePlan(rawPoses)
      castGen++
      precomp = { steps: [], done: false }
    },
    makeOne() {
      if (!precomp || precomp.done) return false
      stepPrecomp()
      return true
    },
    get stepsMade() {
      return precomp?.steps.length ?? 0
    },
    packed(fromIdx: number, toIdx = precomp?.steps.length ?? 0) {
      return (precomp?.steps ?? []).slice(fromIdx, toIdx).map((s) => {
        const last = s.last instanceof Float64Array ? s.last : encodeDepthGraph(s.last)
        const air = s.airs instanceof Float64Array ? s.airs : encodeAirMap(s.airs)
        return { last, airs: air }
      })
    },
    feed(msg: { cast: number; steps: Array<{ last: Float64Array; airs: Float64Array }>; done: boolean }) {
      if (precomp && msg.cast === castGen) {
        precomp.steps.push(...msg.steps)
        precomp.done = msg.done
      }
    },
    get casts() {
      return castGen
    },
    get made() {
      return precomp?.done ?? false
    },
    ahead(heightsU: number) {
      const { p, list } = evalPrecompFrame(heightsU)
      return {
        cards: (precomp?.steps.length ? applyAirMap(list, getStepAir(heightsU)) : list).map((x) => x.card),
        lens: lensAt(p),
      }
    },
    resize(next: { width: number; height: number }) {
      frame = next
      const cold = hero.time === 0
      hero.resize(frame)
      if (opts.still && cold) hero.warm(14)
      plan = null
      precomp = null
      fadeState = null
      airs.clear()
    },
    step(
      dt: number,
      pointer: PointerSample = IDLE_POINTER,
      state: { progress: number; wall: Rect | null; over?: number; slide?: number; heights?: number } = {
        progress: 0,
        wall: null,
      }
    ) {
      progress = state.progress
      syncWallBox(state.wall)
      const speed = heroMotionDecay(progress)
      const lensDamp = 1 - linearBand(progress, HERO_STAGE.lens)
      const heroInGain = 1 - smoothstep(HERO_TIMING.hero[0], HERO_TIMING.hero[1], progress)
      const dampedPtr: PointerSample =
        heroInGain > 0
          ? (() => {
              const dx = pointer.x - frame.width / 2
              const dy = pointer.y - frame.height / 2
              const k = 1 - lensDamp * (0.2 * Math.exp(-((Math.hypot(dx, dy) / Math.min(frame.width, frame.height)) ** 2) / (2 * 0.42 ** 2)))
              return { ...pointer, x: frame.width / 2 + dx * k, y: frame.height / 2 + dy * k, vx: pointer.vx * k, vy: pointer.vy * k }
            })()
          : IDLE_POINTER

      hero.step(dt, dampedPtr, speed, heroInGain)
      lastCards.clear()
      for (const raw of hero.poses()) lastCards.set(raw.n, poseFromSimCard(raw, heroCardH()))

      if (wall) slideWallRows(wall, rowOffsets, opts.still ? 0 : state.slide ?? 0)
      if (speed > 0) {
        plan = null
        precomp = null
      } else if (!plan || plan.wall !== wall) {
        if (plan && plan.wall !== wall) airs.clear()
        const poses = hero.poses()
        castInputSnapshot = { poses, slid: state.slide ?? 0 }
        plan = makePlan(poses)
        castGen++
        precomp = { steps: [], done: false }
      } else if (!opts.fed) {
        const deadline = performance.now() + (opts.budget ?? 2)
        while (precomp && !precomp.done && performance.now() < deadline) stepPrecomp()
      }

      const sortOrSkip = (items: ReturnType<typeof listAt>, prev?: DepthGraph) =>
        (state.over ?? 0) > 0 ? items.map((x) => x.card) : paintSort(items, prev)

      let cards: CardPose[]
      if (plan && precomp?.steps.length) {
        const hU = resolveHeightCoord(state)
        if (!wasPrecomp && airs.size) fadeState = { from: airs, at: hU }
        wasPrecomp = true
        let map = getStepAir(hU)
        if (fadeState) {
          const u = clamp(Math.abs(hU - fadeState.at) / HERO_IDLE_SPEC.fade, 0, 1)
          if (u >= 1) fadeState = null
          else map = lerpAirMap(fadeState.from, map, u * u * (3 - 2 * u))
        }
        airs = map
        cards = sortOrSkip(applyAirMap(listAt(), airs), getStepGraph(hU))
      } else {
        wasPrecomp = false
        const raw = listAt()
        if (plan) {
          const nextAirs = new Map<number, AirState>()
          cards = sortOrSkip(
            raw.map((item) => {
              const prev = airs.get(item.card.key) ?? (item.twin === undefined ? undefined : airs.get(item.twin))
              const [c, aOut] = mergeCardAndAir(
                item.card,
                { ...stepMotionAir(prev, item.card.at, item.card.q, dt), line: prev?.line, aim: prev?.aim },
                dt
              )
              nextAirs.set(item.card.key, aOut)
              return { ...item, card: c }
            })
          )
          airs = nextAirs
        } else {
          const nextAirs = new Map<number, AirState>()
          cards = sortOrSkip(
            raw.map((item) => {
              const prev = airs.get(item.card.key)
              if (!prev) return item
              const [c, aOut] = mergeCardAndAir(
                item.card,
                { ...decayAir(prev, item.card.at, dt), line: prev.line, aim: prev.aim },
                dt
              )
              nextAirs.set(item.card.key, aOut)
              return { ...item, card: c }
            })
          )
          airs = nextAirs
        }
      }

      cutRect = wallBox && plan ? computeCut(wallBox, cards) : null
      return cards
    },
  }
}

export { wrapPhase }
