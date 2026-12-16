export type Vec3 = [number, number, number]
export type Quat = [number, number, number, number]

export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}
export const quinticEase = (x: number) => {
  const t = clamp(x, 0, 1)
  return t * t * t * (t * (6 * t - 15) + 10)
}
export const cubicEase = (x: number) => {
  const t = clamp(x, 0, 1)
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

export function createRng(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 1831565813) | 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function convexHull(points: Array<[number, number]>): Array<[number, number]> {
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (pts: Array<[number, number]>) =>
    pts.reduce<Array<[number, number]>>((acc, p) => {
      while (acc.length > 1 && cross(acc[acc.length - 2]!, acc[acc.length - 1]!, p) <= 0) acc.pop()
      acc.push(p)
      return acc
    }, [])
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  return [...half(sorted).slice(0, -1), ...half(sorted.toReversed()).slice(0, -1)]
}

export const vecDot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const vecCross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const vecScale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
export const vecNorm = (a: Vec3): Vec3 => vecScale(a, 1 / Math.max(1e-12, Math.sqrt(vecDot(a, a))))

export const quatMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]

export const quatNorm = (q: Quat): Quat => {
  const len = Math.hypot(q[0], q[1], q[2], q[3])
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len]
}

export function quatRotate(q: Quat, v: Vec3): Vec3 {
  const qv: Vec3 = [q[0], q[1], q[2]]
  const uv = vecScale(vecCross(qv, v), 2)
  const uuv = vecCross(qv, uv)
  return [v[0] + q[3] * uv[0] + uuv[0], v[1] + q[3] * uv[1] + uuv[1], v[2] + q[3] * uv[2] + uuv[2]]
}

export function quatFromEuler(rx: number, ry: number, rz: number): Quat {
  const [cx, cy, cz] = [Math.cos(rx / 2), Math.cos(ry / 2), Math.cos(rz / 2)]
  const [sx, sy, sz] = [Math.sin(rx / 2), Math.sin(ry / 2), Math.sin(rz / 2)]
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ]
}

export function quatFromAxisAngleVec(v: Vec3): Quat {
  const len = Math.sqrt(vecDot(v, v))
  if (len < 1e-9) return [0, 0, 0, 1]
  const k = Math.sin(len / 2) / len
  return [v[0] * k, v[1] * k, v[2] * k, Math.cos(len / 2)]
}

export function quatSlerpLinear(a: Quat, b: Quat, t: number): Quat {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1
  return quatNorm([
    a[0] * (1 - t) + b[0] * sign * t,
    a[1] * (1 - t) + b[1] * sign * t,
    a[2] * (1 - t) + b[2] * sign * t,
    a[3] * (1 - t) + b[3] * sign * t,
  ])
}

export const FOCAL_LEN = 1000
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
export const CARD_ASPECT = 720 / 1019
export const PAPER_DEFAULT = {
  bend: 0.6,
  flutter: 0.35,
  corner: 0.55,
  flutterRange: [0.7, 1.2] as [number, number],
  fovRad: (50 * Math.PI) / 180,
}

export interface DrumSpec {
  middle: number
  flat: number
  radius: number
  weight: number
  shade?: number
}

export interface TubePose {
  along: number
  heading: number
  roll: number
  size: number
  pushed: [number, number]
  toward: number
}

export interface CardLens {
  zoom: number
  shift: [number, number]
}

export interface CardPose {
  key: number
  picture: number
  at: Vec3
  q: Quat
  size: number
  bend: number
  axis: number
  flutter: number
  phase: number
  corner: number
  clip: number
  haze: number
  shape: [number, number] | null
  tube: TubePose | null
  shows?: number
  drum?: DrumSpec
  felt?: Vec3
  lens?: CardLens
}

export function drumProfile(pos: number, flat: number, radius: number): [number, number, number] {
  const d = Math.abs(pos) - flat
  if (d <= 0) return [pos, 0, 0]
  const ang = Math.min(d / radius, Math.PI / 2)
  return [Math.sign(pos) * (flat + radius * Math.sin(ang)), -radius * (1 - Math.cos(ang)), Math.sign(pos) * ang]
}

function applyDrum(drum: DrumSpec, yOffset: number): [number, number] {
  const [x0, z0, ang] = drumProfile(drum.middle, drum.flat, drum.radius)
  const [x1, z1] = drumProfile(drum.middle + yOffset, drum.flat, drum.radius)
  const [dx, dz] = [x1 - x0, z1 - z0]
  const [c, s] = [Math.cos(ang), Math.sin(ang)]
  return [lerp(yOffset, dx * c - dz * s, drum.weight), lerp(0, dx * s + dz * c, drum.weight)]
}

export const makeBasePose = (
  key: number,
  picture: number,
  at: Vec3,
  q: Quat,
  size: number
): CardPose => ({
  key,
  picture,
  at,
  q,
  size,
  bend: 0,
  axis: 0,
  flutter: 0,
  phase: 0,
  corner: 0,
  clip: 0,
  haze: 0,
  shape: null,
  tube: null,
})

export interface RawSimCard {
  n: number
  picture: number
  x: number
  y: number
  m: number
  q: Quat
  bend: number
  axis: number
  flutter: number
  phase: number
  shows?: number
  wrapped?: boolean
  toward: number
  s: number
  angle: number
  roll: number
  pushed: [number, number]
}

export function poseFromSimCard(c: RawSimCard, size: number): CardPose {
  return {
    ...makeBasePose(c.n, c.picture, [c.x / c.m, -c.y / c.m, FOCAL_LEN - FOCAL_LEN / c.m], c.q, size),
    bend: c.bend,
    axis: c.axis,
    flutter: c.flutter,
    phase: c.phase,
    ...(c.shows === undefined ? {} : { shows: c.shows }),
    tube:
      c.toward < 1
        ? {
            along: c.s,
            heading: c.angle,
            roll: c.roll,
            size,
            pushed: [c.pushed[0] / c.m, -c.pushed[1] / c.m],
            toward: c.toward,
          }
        : null,
  }
}

export const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

export function lerpPose(a: CardPose, b: CardPose, t: number): CardPose {
  if (t <= 0) return a
  if (t >= 1) return b
  return {
    key: a.key,
    picture: a.picture,
    at: [lerp(a.at[0], b.at[0], t), lerp(a.at[1], b.at[1], t), lerp(a.at[2], b.at[2], t)],
    q: quatSlerpLinear(a.q, b.q, t),
    size: lerp(a.size, b.size, t),
    bend: lerp(a.bend, b.bend, t),
    axis: a.axis + (angleDelta(2 * a.axis, 2 * b.axis) / 2) * t,
    flutter: lerp(a.flutter, b.flutter, t),
    phase: a.phase + angleDelta(a.phase, b.phase) * t,
    corner: lerp(a.corner, b.corner, t),
    clip: lerp(a.clip, b.clip, t),
    haze: lerp(a.haze, b.haze, t),
    ...(a.shows === undefined && b.shows === undefined
      ? {}
      : { shows: lerp(a.shows ?? 1, b.shows ?? 1, t) }),
    shape:
      a.shape && b.shape
        ? [lerp(a.shape[0], b.shape[0], t), lerp(a.shape[1], b.shape[1], t)]
        : a.shape,
    tube: a.tube ? { ...a.tube, toward: lerp(a.tube.toward, 1, t) } : null,
    drum: b.drum
      ? {
          ...b.drum,
          middle: a.drum ? lerp(a.drum.middle, b.drum.middle, t) : b.drum.middle,
          weight: lerp(a.drum?.weight ?? 0, b.drum.weight, t),
        }
      : a.drum && { ...a.drum, weight: lerp(a.drum.weight, 0, t) },
  }
}

export function cardPoint3D(pose: CardPose, rx: number, ry: number, u: number, v: number): Vec3 {
  const localY = (v * ry * pose.size) / 2
  const [y, z] = pose.drum ? applyDrum(pose.drum, localY) : [localY, 0]
  const rotated = quatRotate(pose.q, [(u * rx * pose.size) / 2, y, z])
  return [pose.at[0] + rotated[0], pose.at[1] + rotated[1], pose.at[2] + rotated[2]]
}

export function cardQuadCorners(pose: CardPose, rx: number, ry: number): Vec3[] {
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([u, v]) => cardPoint3D(pose, rx, ry, u, v))
}

export function cardRibbonOutline(pose: CardPose, rx: number, ry: number, steps: number): Vec3[] {
  const vs = Array.from({ length: steps + 1 }, (_, i) => -1 + (2 * i) / steps)
  return [
    ...vs.map((v) => cardPoint3D(pose, rx, ry, 1, v)),
    ...vs.toReversed().map((v) => cardPoint3D(pose, rx, ry, -1, v)),
  ]
}
