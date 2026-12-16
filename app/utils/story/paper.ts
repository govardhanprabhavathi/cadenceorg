import {
  clamp,
  createRng,
  quatFromAxisAngleVec,
  quatMul,
  quatNorm,
  quatRotate,
  quatSlerpLinear,
  smoothstep,
  vecCross,
  vecDot,
  vecNorm,
  vecScale,
  type Quat,
  type Vec3,
} from './math'

export const PAPER_OMEGA = (2 * Math.PI) / 1.15
export const PAPER_ZETA = 0.56

export function stepSpringSecondOrder(
  state: { x: number; v: number },
  force: number,
  dt: number,
  omega = PAPER_OMEGA,
  zeta = PAPER_ZETA
) {
  const v = (state.v + (force - omega * omega * state.x) * dt) / (1 + 2 * zeta * omega * dt)
  return {
    x: state.x + v * dt,
    v: clamp(v, -1e5, 1e5),
  }
}

export const PAPER_AXIS_SNAP = Math.PI / 8
export const wrapAxis = (a: number) => Math.atan2(Math.sin(2 * a), Math.cos(2 * a)) / 2
export const wrapPhase = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export const PAPER_DRAG = {
  full: 2400,
  bend: 1.1,
  flutter: 0.05,
  takes: 10,
  lets: 5,
  swing: 4,
}

export interface AirState {
  at: Vec3
  bend: number
  bends: number
  axis: number
  flutter: number
  flutters: number
  phase: number
  line?: number
  aim?: number
}

const AIR_STRIDE = 12

export function encodeAirMap(map: Map<number, AirState>): Float64Array {
  const arr = new Float64Array(map.size * AIR_STRIDE)
  let ptr = 0
  for (const [k, s] of map) {
    arr.set(
      [k, ...s.at, s.bend, s.bends, s.axis, s.flutter, s.flutters, s.phase, s.line ?? NaN, s.aim ?? NaN],
      ptr
    )
    ptr += AIR_STRIDE
  }
  return arr
}

export function decodeAirMap(arr: Float64Array): Map<number, AirState> {
  const map = new Map<number, AirState>()
  for (let ptr = 0; ptr < arr.length; ptr += AIR_STRIDE) {
    const state: AirState = {
      at: [arr[ptr + 1]!, arr[ptr + 2]!, arr[ptr + 3]!],
      bend: arr[ptr + 4]!,
      bends: arr[ptr + 5]!,
      axis: arr[ptr + 6]!,
      flutter: arr[ptr + 7]!,
      flutters: arr[ptr + 8]!,
      phase: arr[ptr + 9]!,
    }
    const line = arr[ptr + 10]!
    const aim = arr[ptr + 11]!
    if (!Number.isNaN(line)) state.line = line
    if (!Number.isNaN(aim)) state.aim = aim
    map.set(arr[ptr]!, state)
  }
  return map
}

function stepEnvelope(val: number, vel: number, target: number, dt: number): [number, number] {
  const k = Math.abs(target) > Math.abs(val) ? PAPER_DRAG.takes : PAPER_DRAG.lets
  const dx = val - target
  const b = vel + k * dx
  const decay = Math.exp(-k * dt)
  return [target + (dx + b * dt) * decay, (vel - k * b * dt) * decay]
}

export function stepMotionAir(
  prev: AirState | undefined,
  at: Vec3,
  q: Quat,
  dt: number,
  scale = 1
): AirState {
  if (!prev) {
    return { at, bend: 0, bends: 0, axis: 0, flutter: 0, flutters: 0, phase: 0 }
  }
  if (dt <= 0) {
    return { ...prev, at }
  }
  const invDt = scale / dt
  const vel: Vec3 = [(at[0] - prev.at[0]) * invDt, (at[1] - prev.at[1]) * invDt, (at[2] - prev.at[2]) * invDt]
  const speed = Math.hypot(...vel)
  const vNorm = vecDot(vel, quatRotate(q, [0, 0, 1]))
  const vX = vecDot(vel, quatRotate(q, [1, 0, 0]))
  const vY = vecDot(vel, quatRotate(q, [0, 1, 0]))
  const targetBend = Math.tanh(-vNorm / PAPER_DRAG.full) * PAPER_DRAG.bend
  const targetFlutter = Math.tanh(speed / PAPER_DRAG.full) * PAPER_DRAG.flutter
  const targetAxis = Math.hypot(vX, vY) > 0.3 * Math.abs(vNorm) && speed > 1 ? Math.atan2(vY, vX) : 0
  const [bend, bends] = stepEnvelope(prev.bend, prev.bends, targetBend, dt)
  const [flutter, flutters] = stepEnvelope(prev.flutter, prev.flutters, targetFlutter, dt)
  return {
    at,
    bend,
    bends,
    axis: prev.axis + Math.atan(Math.tan(targetAxis - prev.axis)) * (1 - Math.exp(-dt * PAPER_DRAG.swing)),
    flutter,
    flutters,
    phase: prev.phase + dt * (6 + 12 * Math.min(1, speed / PAPER_DRAG.full)),
  }
}

export function decayAir(prev: AirState, at: Vec3, dt: number): AirState {
  const [bend, bends] = stepEnvelope(prev.bend, prev.bends, 0, dt)
  const [flutter, flutters] = stepEnvelope(prev.flutter, prev.flutters, 0, dt)
  return {
    at,
    bend,
    bends,
    axis: prev.axis,
    flutter,
    flutters,
    phase: prev.phase,
  }
}

export function mergeCardAndAir<T extends { bend: number; axis: number; flutter: number; phase: number }>(
  card: T,
  air: AirState,
  dt: number,
  soften = false
): [T, AirState] {
  const airBend = soften ? air.bend * (1 - smoothstep(0, 0.45, Math.abs(card.bend))) : air.bend
  const bendAlong = (theta: number) =>
    card.bend * Math.cos(theta - card.axis) ** 2 + airBend * Math.cos(theta - air.axis) ** 2

  const [ca, sa, cb, sb] = [Math.cos(card.axis), Math.sin(card.axis), Math.cos(air.axis), Math.sin(air.axis)]
  const xx = card.bend * ca * ca + airBend * cb * cb
  const yy = card.bend * sa * sa + airBend * sb * sb
  const xy = card.bend * ca * sa + airBend * cb * sb
  const cand = Math.atan2(2 * xy, xx - yy) / 2
  const dominant =
    Math.abs(card.bend) + Math.abs(airBend) < 1e-9
      ? air.axis
      : Math.abs(bendAlong(cand)) >= Math.abs(bendAlong(cand + Math.PI / 2))
      ? cand
      : cand + Math.PI / 2

  const curLine = air.line ?? dominant
  const [e0, e1] = [Math.abs(bendAlong(dominant)), Math.abs(bendAlong(dominant + Math.PI / 2))]
  const aniso = e0 > 1e-9 ? ((e0 - e1) / e0) ** 2 : 0
  const aimDelta = air.aim === undefined ? 0 : wrapAxis(dominant - air.aim)
  const baseLine = curLine + (dt > 0 && Math.abs(aimDelta) < PAPER_AXIS_SNAP ? aimDelta * aniso : 0)
  const nextLine = baseLine + wrapAxis(dominant - baseLine) * (1 - Math.exp(-dt * PAPER_DRAG.swing))

  const fc = card.flutter * Math.cos(card.phase) + air.flutter * Math.cos(air.phase)
  const fs = card.flutter * Math.sin(card.phase) + air.flutter * Math.sin(air.phase)

  return [
    {
      ...card,
      bend: bendAlong(nextLine),
      axis: nextLine,
      flutter: Math.hypot(fc, fs),
      phase: fc === 0 && fs === 0 ? card.phase : Math.atan2(fs, fc),
    },
    {
      ...air,
      line: nextLine,
      aim: dominant,
    },
  ]
}

export function softCap(x: number, max: number, knee: number): number {
  return knee <= 0
    ? Math.min(x, max)
    : x <= max - knee
    ? x
    : x >= max + knee
    ? max
    : max - (max + knee - x) ** 2 / (4 * knee)
}

const AIR_FLOW = 1000
const WIND_MODES = 4
const FLIGHT_STEPS = 480
const FLIGHT_SAMPLE_STEP = 4
const FLIGHT_STRIDE = 8

export interface WindField {
  flow: number
  toWay: number
  gusts: number
  sway: number[]
  modes: Array<{
    k: Vec3
    along: Vec3
    swirl: Vec3
    phase: number
    beat: number
  }>
}

export function createWindField(seed: number): WindField {
  const rng = createRng(seed)
  const modes = Array.from({ length: WIND_MODES }, () => {
    const z = rng() * 2 - 1
    const phi = rng() * Math.PI * 2
    const dir: Vec3 = [Math.sqrt(1 - z * z) * Math.cos(phi), Math.sqrt(1 - z * z) * Math.sin(phi), z]
    const ortho = vecNorm(vecCross(dir, Math.abs(dir[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]))
    const freq = ((2 * Math.PI) / 620) * (0.7 + 0.6 * rng())
    const k = vecScale(dir, freq)
    return {
      k,
      along: vecScale(vecCross(k, ortho), (0.22 * AIR_FLOW) / freq),
      swirl: vecScale(ortho, 2.6),
      phase: rng() * Math.PI * 2,
      beat: (1 + Math.floor(rng() * 3)) * (rng() < 0.5 ? -1 : 1),
    }
  })
  return {
    flow: AIR_FLOW,
    toWay: 1.6,
    gusts: 0.35,
    sway: [0, 0, 0, 0].map(() => rng() * Math.PI * 2),
    modes,
  }
}

function gustFactor(field: WindField, t: number): number {
  const ang = 2 * Math.PI * t
  return 1 + field.gusts * (0.6 * Math.sin(ang + field.sway[0]!) + 0.4 * Math.sin(2 * ang + field.sway[1]!))
}

function sampleWindVel(field: WindField, pos: Vec3, slip: Vec3, t: number, env: number): Vec3 {
  const ang = 2 * Math.PI * t
  const gust = field.flow * field.gusts * 0.25
  let vx = -field.toWay * slip[0] + gust * Math.sin(ang + field.sway[2]!)
  let vy = -field.toWay * slip[1] + gust * 0.6 * Math.sin(2 * ang + field.sway[3]!)
  let vz = 0
  for (const m of field.modes) {
    const c = Math.cos(vecDot(m.k, pos) + m.phase + m.beat * ang)
    vx += c * m.along[0]
    vy += c * m.along[1]
    vz += c * m.along[2]
  }
  return [vx * env, vy * env, vz * env]
}

function sampleWindCurl(field: WindField, pos: Vec3, t: number, env: number): Vec3 {
  const ang = 2 * Math.PI * t
  const out: Vec3 = [0, 0, 0]
  for (const m of field.modes) {
    const k = Math.sin(vecDot(m.k, pos) + m.phase + m.beat * ang) * env
    out[0] += k * m.swirl[0]
    out[1] += k * m.swirl[1]
    out[2] += k * m.swirl[2]
  }
  return out
}

export function bakeCardFlight(params: {
  air: WindField
  seed: number
  heading: number
  roll: number
  from: Quat
  t0: number
  span: number
}): Float32Array {
  const out = new Float32Array(968)
  const { air } = params
  const rng = createRng(Math.imul(params.seed + 1, 2246822507))
  const jitter = (s = 1) => (rng() * 2 - 1) * s
  const flow = air.flow
  const h = 1 / FLIGHT_STEPS
  const bias = vecNorm([0.22 * Math.cos(params.heading), -0.22 * Math.sin(params.heading), 1])
  const seedOff: Vec3 = [jitter(4000), jitter(4000), jitter(4000)]
  let slip: Vec3 = [0, 0, 0]
  let slipVel: Vec3 = [0, 0, 0]
  let q: Quat = [...params.from]
  let angVel: Vec3 = [0, 0, 0]

  for (let i = 0; i <= FLIGHT_STEPS; i++) {
    const u = i * h
    const env = smoothstep(0, 0.14, u) * (0.5 + 0.5 * (1 - smoothstep(0.14, 0.7, u)))
    const t = params.t0 + u * params.span
    const pos: Vec3 = [seedOff[0] + slip[0], seedOff[1] + slip[1], seedOff[2] + 0.35 * flow * u]
    const w = sampleWindVel(air, pos, slip, t, env)
    const normal = quatRotate(q, [0, 0, 1])
    const relW: Vec3 = [w[0] - slipVel[0], w[1] - slipVel[1], w[2] - slipVel[2]]
    const push = 0.35 * env * flow * gustFactor(air, t)
    const fallDir = vecNorm([bias[0] * env, bias[1] * env, bias[2]])
    const relAir: Vec3 = [
      relW[0] + push * fallDir[0],
      relW[1] + push * fallDir[1],
      relW[2] + push * fallDir[2],
    ]

    if (i % FLIGHT_SAMPLE_STEP === 0) {
      const press = clamp(vecDot(relAir, normal) / (0.8 * flow), -1, 1)
      const rush = clamp(Math.sqrt(vecDot(relAir, relAir)) / (0.8 * flow), 0, 1)
      out.set([slip[0] * 1.3, slip[1] * 1.3, ...q, press, rush], (i / FLIGHT_SAMPLE_STEP) * FLIGHT_STRIDE)
    }
    if (i === FLIGHT_STEPS) break

    const vn = vecDot(relW, normal)
    const vt: Vec3 = [relW[0] - vn * normal[0], relW[1] - vn * normal[1], relW[2] - vn * normal[2]]
    const vtLen = Math.sqrt(vecDot(vt, vt))
    const acc = [0, 1, 2].map(
      (k) => (8 * vn * Math.abs(vn) * normal[k]!) / flow + (0.8 * vtLen * vt[k]!) / flow
    )
    const curl = sampleWindCurl(air, pos, t, env)
    const torqueDir = vecCross(normal, fallDir)
    const torqueGain = 34 * (vecDot(fallDir, normal) < 0 ? -1 : 1)
    const up = quatRotate(q, [0, 1, 0])
    const rollErr = Math.atan2(-up[0], up[1]) - params.roll
    const rollRestoring = -68 * Math.sin(Math.atan2(Math.sin(rollErr), Math.cos(rollErr)) / 2)
    const angAcc = [0, 1, 2].map(
      (k) => torqueGain * torqueDir[k]! + (k === 2 ? rollRestoring : 0) + 3 * (curl[k]! - angVel[k]!) - angVel[k]!
    )

    slipVel = [slipVel[0] + acc[0]! * h, slipVel[1] + acc[1]! * h, slipVel[2] + acc[2]! * h]
    slip = [slip[0] + slipVel[0] * h, slip[1] + slipVel[1] * h, 0]
    angVel = [angVel[0] + angAcc[0]! * h, angVel[1] + angAcc[1]! * h, angVel[2] + angAcc[2]! * h]
    const dq = quatMul([angVel[0], angVel[1], angVel[2], 0], q)
    q = quatNorm([
      q[0] + 0.5 * h * dq[0],
      q[1] + 0.5 * h * dq[1],
      q[2] + 0.5 * h * dq[2],
      q[3] + 0.5 * h * dq[3],
    ])
  }

  return out
}

export function sampleBakedFlight(table: Float32Array, u: number) {
  const s = clamp(u, 0, 1) * 120
  const i = Math.min(120, Math.floor(s))
  const t = s - i
  const read = (idx: number) => {
    const p = idx * FLIGHT_STRIDE
    return {
      slip: [table[p]!, table[p + 1]!] as [number, number],
      q: [table[p + 2]!, table[p + 3]!, table[p + 4]!, table[p + 5]!] as Quat,
      press: table[p + 6]!,
      rush: table[p + 7]!,
    }
  }
  const a = read(i)
  if (t === 0) return a
  const b = read(i + 1)
  return {
    slip: [a.slip[0] + (b.slip[0] - a.slip[0]) * t, a.slip[1] + (b.slip[1] - a.slip[1]) * t] as [
      number,
      number,
    ],
    q: quatSlerpLinear(a.q, b.q, t),
    press: a.press + (b.press - a.press) * t,
    rush: a.rush + (b.rush - a.rush) * t,
  }
}
