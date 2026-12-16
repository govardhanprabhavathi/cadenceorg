import {
  FOCAL_LEN,
  GOLDEN_ANGLE,
  PAPER_DEFAULT,
  clamp,
  createRng,
  lerp,
  quatFromAxisAngleVec,
  quatFromEuler,
  quatMul,
  smoothstep,
  type Quat,
} from './math'
import {
  bakeCardFlight,
  createWindField,
  PAPER_OMEGA,
  sampleBakedFlight,
  stepSpringSecondOrder,
} from './paper'

export const HERO_CARD_BASE = 325
export const heroScaleFactor = (view: { width: number; height: number }) =>
  clamp(Math.min(view.width, view.height) / 900, 0.55, 1.15)
export const heroCardSize = (view: { width: number; height: number }) =>
  HERO_CARD_BASE * heroScaleFactor(view)

export function ringRadii(view: { width: number; height: number }) {
  const short = Math.min(view.width, view.height)
  return {
    R: clamp(0.312 * short, 110, 350),
    a: clamp(0.11 * short, 39, 125),
  }
}

const tubeStep = (s: number, R: number, a: number) => {
  const arc = a * (Math.PI - PAPER_DEFAULT.fovRad)
  if (s < 0) return { rho: R - a, z: s, along: 0, up: 1 }
  const ang = Math.PI - Math.min(s, arc) / a
  const past = Math.max(0, s - arc)
  const along = Math.sin(ang)
  const up = -Math.cos(ang)
  return {
    rho: R + a * Math.cos(ang) + past * along,
    z: a * Math.sin(ang) + past * up,
    along,
    up,
  }
}

const frustumEdgeDist = (ang: number, view: { width: number; height: number }) =>
  Math.min(
    view.width / 2 / Math.max(1e-9, Math.abs(Math.cos(ang))),
    view.height / 2 / Math.max(1e-9, Math.abs(Math.sin(ang)))
  )

const marginDist = (near: number, view: { width: number; height: number }) =>
  heroCardSize(view) * near * 0.8

const maxReach = (view: { width: number; height: number }) =>
  Math.hypot(view.width, view.height) / 2 + marginDist(PAPER_DEFAULT.flutterRange[1], view)

const P_SHIFT = 0.08
const P_EXP = 1.6
const P_NORM = (1 + P_SHIFT) ** P_EXP - P_SHIFT ** P_EXP
const radialCurve = (u: number) => ((u + P_SHIFT) ** P_EXP - P_SHIFT ** P_EXP) / P_NORM
const invRadialCurve = (v: number) => (v * P_NORM + P_SHIFT ** P_EXP) ** (1 / P_EXP) - P_SHIFT
const easeFlight = (t: number) => t - 2 * (1 - Math.exp(-t / 2))
const solveEaseFlight = (target: number) => {
  let lo = 0
  let hi = target + 2
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2
    if (easeFlight(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

const zFromCenter = (dz: number) => FOCAL_LEN - FOCAL_LEN / PAPER_DEFAULT.corner - dz
const magAtZ = (z: number) => FOCAL_LEN / (FOCAL_LEN - z)
const hermite = (p0: number, m0: number, p1: number, m1: number, t: number) => {
  const t2 = t * t
  const t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1
}

export interface RailSpec {
  n: number
  angle: number
  cos: number
  sin: number
  roll: number
  half: number
  near: number
  R: number
  a: number
  from: number
  off: number
  leaves: Quat
  rho: number
  z: number
  exit: number
  freeAt: number
  life: number
  reach: number
}

function makeRail(index: number, view: { width: number; height: number }, aspect: number): RailSpec {
  const rng = createRng(Math.imul(index + 1, 2654435761))
  const angle = index * GOLDEN_ANGLE + (rng() * 2 - 1) * 0.1
  const near = lerp(PAPER_DEFAULT.flutterRange[0], PAPER_DEFAULT.flutterRange[1], rng())
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const size = heroCardSize(view)
  const half = (aspect >= 1 ? size / aspect : size) / 2
  const radii = ringRadii(view)
  const R = radii.R / PAPER_DEFAULT.corner
  const a = radii.a / PAPER_DEFAULT.corner
  const from = -half - 0.1 * a
  const off = a * (Math.PI - PAPER_DEFAULT.fovRad) + half
  const edge = tubeStep(off, R, a)
  const z = zFromCenter(a) + edge.z
  const roll = Math.PI / 2 - angle
  const leaves = quatMul(
    quatFromAxisAngleVec([
      sin * (Math.PI / 2 - PAPER_DEFAULT.fovRad),
      cos * (Math.PI / 2 - PAPER_DEFAULT.fovRad),
      0,
    ]),
    quatFromEuler(0, 0, roll)
  )
  const exit = frustumEdgeDist(angle, view) + marginDist(near, view)
  const reach = maxReach(view)
  const tubeSpan = PAPER_DEFAULT.corner * (off - from)

  return {
    n: index,
    angle,
    cos,
    sin,
    roll,
    half,
    near,
    R,
    a,
    from,
    off,
    leaves,
    rho: edge.rho,
    z,
    exit,
    freeAt: solveEaseFlight(10 * invRadialCurve(tubeSpan / reach)),
    life: solveEaseFlight(10 * invRadialCurve((tubeSpan + exit - edge.rho * magAtZ(z)) / reach)),
    reach,
  }
}

function evalRail(rail: RailSpec, age: number) {
  const traveled = rail.reach * radialCurve(easeFlight(clamp(age, 0, rail.life)) / 10)
  const tubeLen = PAPER_DEFAULT.corner * (rail.off - rail.from)
  const s = rail.from + traveled / PAPER_DEFAULT.corner
  const wrapped = age < rail.freeAt
  const toward = wrapped ? 0 : smoothstep(rail.freeAt, rail.freeAt + 0.4, age)
  let rho: number
  let z: number

  if (wrapped) {
    const p = tubeStep(s, rail.R, rail.a)
    rho = p.rho
    z = zFromCenter(rail.a) + p.z
  } else {
    const outDist = rail.exit - rail.rho * magAtZ(rail.z)
    const u = clamp((traveled - tubeLen) / outDist, 0, 1)
    const dstRho = rail.exit / rail.near
    const dstZ = FOCAL_LEN - FOCAL_LEN / rail.near
    const span = Math.hypot(dstRho - rail.rho, dstZ - rail.z)
    rho = hermite(rail.rho, Math.sin(PAPER_DEFAULT.fovRad) * span, dstRho, dstRho - rail.rho, u)
    z = hermite(rail.z, -Math.cos(PAPER_DEFAULT.fovRad) * span, dstZ, dstZ - rail.z, u)
  }

  const m = magAtZ(z)
  const r = rho * m
  return {
    r,
    s,
    wrapped,
    toward,
    m,
    x: r * rail.cos,
    y: r * rail.sin,
  }
}

export interface PointerSample {
  x: number
  y: number
  vx: number
  vy: number
  active: boolean
}

export const IDLE_POINTER: PointerSample = { x: 0, y: 0, vx: 0, vy: 0, active: false }

function pointerForce(
  pt: { x: number; y: number },
  radius: number,
  pointer: PointerSample
) {
  if (!pointer.active) return { fx: 0, fy: 0, w: 0 }
  const dx = pt.x - pointer.x
  const dy = pt.y - pointer.y
  const d = Math.hypot(dx, dy)
  if (d >= radius) return { fx: 0, fy: 0, w: 0 }
  const falloff = (1 - (d / radius) ** 2) ** 2
  const speed = Math.hypot(pointer.vx, pointer.vy)
  const cap = Math.min(speed, 2000)
  const ux = d > 0.001 ? dx / d : speed > 0 ? pointer.vx / speed : 0
  const uy = d > 0.001 ? dy / d : speed > 0 ? pointer.vy / speed : 0
  const follow = speed > 0 ? (cap / speed) * 4.8 : 0
  return {
    fx: falloff * (ux * (1950 + 4.4 * cap) + pointer.vx * follow),
    fy: falloff * (uy * (1950 + 4.4 * cap) + pointer.vy * follow),
    w: falloff,
  }
}

export function radialShieldFactor(dist: number, radius: number): number {
  return 0.08 + 0.92 * smoothstep(0.35 * radius, 1.45 * radius, dist)
}

const SIM_STEP = 1 / 120
const MAX_STEP = 0.1
const SPAWN_AT = 0.6
const BURST_UNTIL = 2.6
const BURST_MULT = 1.8
const WARMUP_TIMES = 6
const WARMUP_OVER = 2.5
const BACKWARD_FADE = 0.8
const FORCE_TAU = 8
const THROW_SCALE = 0.6
const THROW_LIM = 520
const CURL_OMEGA = (2 * Math.PI) / 1.5
const CURL_ZETA = 0.45
const CURL_CAP = 0.6
const tanhCap = (x: number) => CURL_CAP * Math.tanh(x / CURL_CAP)

interface SheetItem {
  n: number
  picture: number
  born: number
  rail: RailSpec
  flight: Float32Array
  axis: number
  curl: number
  thrown: number
  phase: number
  offset: { x: { x: number; v: number }; y: { x: number; v: number } }
  felt: [number, number]
  turn: { x: { x: number; v: number }; y: { x: number; v: number }; z: { x: number; v: number } }
}

export function createHeroSim(config: {
  frame: { width: number; height: number }
  aspects: number[]
  count: number
  seed?: number
  backward?: boolean
}) {
  const wind = createWindField(config.seed ?? 5)
  let frame = config.frame
  let simTime = 0
  let wallClock = 0
  let nextIdx = 0
  let nextSpawn = SPAWN_AT
  let sheets: SheetItem[] = []

  const meanLife = () => {
    let sum = 0
    for (let i = 0; i < 64; i++) {
      sum += makeRail(i, frame, config.aspects[i % config.aspects.length]!).life
    }
    return sum / 64
  }
  let interval = meanLife() / config.count

  const spawn = (n: number, born: number): SheetItem => {
    const picture = n % config.aspects.length
    const rail = makeRail(n, frame, config.aspects[picture]!)
    const rng = createRng(Math.imul(n + 1, 3266489909))
    return {
      n,
      picture,
      born,
      rail,
      flight: bakeCardFlight({
        air: wind,
        seed: n,
        heading: rail.angle,
        roll: rail.roll,
        from: rail.leaves,
        t0: born / 10,
        span: (rail.life - rail.freeAt) / 10,
      }),
      axis: Math.PI / 2,
      curl: Math.PI / 2,
      thrown: 0,
      phase: rng() * Math.PI * 2,
      offset: { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } },
      felt: [0, 0],
      turn: { x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, z: { x: 0, v: 0 } },
    }
  }

  const sheetAge = (s: SheetItem) => (config.backward ? s.rail.life - (simTime - s.born) : simTime - s.born)

  const readPose = (s: SheetItem) => {
    const age = sheetAge(s)
    const pos = evalRail(s.rail, age)
    const base = {
      n: s.n,
      picture: s.picture,
      m: pos.m,
      wrapped: pos.wrapped,
      s: pos.s,
      toward: pos.toward,
      angle: s.rail.angle,
      roll: s.rail.roll,
      phase: s.phase + simTime * 9,
      axis: s.axis,
      pushed: [s.offset.x.x, s.offset.y.x] as [number, number],
      ...(config.backward ? { shows: smoothstep(0, BACKWARD_FADE, simTime - s.born) } : {}),
    }
    if (pos.wrapped) {
      return {
        ...base,
        x: pos.x + s.offset.x.x,
        y: pos.y + s.offset.y.x,
        q: s.rail.leaves,
        bend: 0,
        flutter: 0,
      }
    }
    const u = clamp((age - s.rail.freeAt) / (s.rail.life - s.rail.freeAt), 0, 1)
    const air = sampleBakedFlight(s.flight, u)
    const scale = heroScaleFactor(frame)
    const { thrown } = s
    return {
      ...base,
      axis: s.curl,
      x: pos.x + air.slip[0] * scale * pos.m + s.offset.x.x,
      y: pos.y - air.slip[1] * scale * pos.m + s.offset.y.x,
      q: quatMul(quatFromAxisAngleVec([s.turn.x.x, s.turn.y.x, s.turn.z.x]), air.q),
      bend: 1.5 * air.press * (1 - thrown) + 1.5 * thrown,
      flutter: 0.045 * air.rush + 0.05 * thrown,
    }
  }

  const integrate = (pointer: PointerSample, dt: number, forceGain: number) => {
    const reachPx = Math.max(190, 0.42 * Math.min(frame.width, frame.height))
    const radii = ringRadii(frame)
    const outerR = radii.R + radii.a
    const kForce = 1 - Math.exp(-dt * FORCE_TAU)
    const kSpin = CURL_OMEGA * CURL_OMEGA

    for (const s of sheets) {
      const pose = readPose(s)
      const pt = { x: frame.width / 2 + pose.x, y: frame.height / 2 + pose.y }
      const f = pointerForce(pt, reachPx, pointer)
      const shield = radialShieldFactor(Math.hypot(pose.x - s.offset.x.x, pose.y - s.offset.y.x), outerR)
      s.felt[0] += (f.fx * shield * forceGain - s.felt[0]) * kForce
      s.felt[1] += (f.fy * shield * forceGain - s.felt[1]) * kForce
      const [fx, fy] = s.felt

      s.offset.x = stepSpringSecondOrder(s.offset.x, fx, dt)
      s.offset.y = stepSpringSecondOrder(s.offset.y, fy, dt)

      const vMag = Math.hypot(s.offset.x.v, s.offset.y.v)
      const energy = Math.hypot(vMag, THROW_SCALE * PAPER_OMEGA * Math.hypot(s.offset.x.x, s.offset.y.x))
      const thrownT = smoothstep(0, THROW_LIM, energy) * smoothstep(0, 0.6, sheetAge(s) - s.rail.freeAt)
      s.thrown += (thrownT - s.thrown) * (1 - Math.exp(-dt * (thrownT > s.thrown ? 6 : 2.5)))

      const curlTarget = vMag > 70 ? Math.atan2(-s.offset.y.v, s.offset.x.v) - s.rail.roll : s.axis
      s.curl += Math.atan(Math.tan(curlTarget - s.curl)) * (1 - Math.exp(-dt * 3))

      const airGain = smoothstep(0, 0.6, sheetAge(s) - s.rail.freeAt)
      const torque = (pt.x - pointer.x) * fy - (pt.y - pointer.y) * fx
      const rxForce = -(s.offset.y.v * 0.003 + fy * 0.0008)
      const ryForce = -(s.offset.x.v * 0.003 + fx * 0.0008)
      s.turn.x = stepSpringSecondOrder(s.turn.x, kSpin * airGain * tanhCap(rxForce), dt, CURL_OMEGA, CURL_ZETA)
      s.turn.y = stepSpringSecondOrder(s.turn.y, kSpin * airGain * tanhCap(ryForce), dt, CURL_OMEGA, CURL_ZETA)
      s.turn.z = stepSpringSecondOrder(
        s.turn.z,
        kSpin * airGain * tanhCap(-torque * 9e-6),
        dt,
        CURL_OMEGA,
        CURL_ZETA
      )
    }
  }

  const advance = (dt: number, pointer: PointerSample, speedScale: number, forceGain: number) => {
    const stepTime = dt * speedScale
    const rate = 1 + (WARMUP_TIMES - 1) * (1 - smoothstep(0, WARMUP_OVER, wallClock + stepTime / 2))
    simTime += stepTime * rate
    wallClock += stepTime
    while (simTime >= nextSpawn) {
      sheets.push(spawn(nextIdx++, nextSpawn))
      nextSpawn += nextSpawn < BURST_UNTIL ? interval / BURST_MULT : interval
    }
    sheets = sheets.filter((s) => simTime - s.born < s.rail.life)
    for (let rem = dt; rem > 1e-9; rem -= SIM_STEP) {
      integrate(pointer, Math.min(SIM_STEP, rem), forceGain)
    }
  }

  return {
    get time() {
      return simTime
    },
    get sheets() {
      return sheets
    },
    get frame() {
      return frame
    },
    step: (dt: number, pointer: PointerSample, speed = 1, gain = 1) =>
      advance(clamp(dt, 0, MAX_STEP), pointer, speed, gain),
    warm: (seconds: number) => {
      for (let t = 0; t < seconds; t += MAX_STEP) advance(MAX_STEP, IDLE_POINTER, 1, 1)
    },
    resize: (next: { width: number; height: number }) => {
      frame = next
      interval = meanLife() / config.count
      for (const s of sheets) {
        const age = sheetAge(s)
        const oldRail = s.rail
        s.rail = makeRail(s.n, frame, config.aspects[s.picture]!)
        const newAge =
          age < oldRail.freeAt
            ? (age / oldRail.freeAt) * s.rail.freeAt
            : s.rail.freeAt + ((age - oldRail.freeAt) / (oldRail.life - oldRail.freeAt)) * (s.rail.life - s.rail.freeAt)
        s.born = config.backward ? simTime - (s.rail.life - newAge) : simTime - newAge
      }
    },
    poses: () => sheets.map(readPose),
  }
}
