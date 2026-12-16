import {
  CARD_ASPECT,
  FOCAL_LEN,
  clamp,
  lerp,
  makeBasePose,
  quatFromAxisAngleVec,
  quatMul,
  quatRotate,
  type CardPose,
} from './math'
import { SECTION_LENGTHS } from './timeline'

const LAST_RATIO = 1 + SECTION_LENGTHS.last / SECTION_LENGTHS.export

export const EXPORT_SPEC = {
  leave: [0, 0.1] as [number, number],
  enter: [0.1, 0.2] as [number, number],
  words: [0.125, 0.275] as [number, number],
  rows: [
    [0.165, 0.255] as [number, number],
    [0.19, 0.28] as [number, number],
  ] as const,
  formats: {
    square: [0.355, 0.535] as [number, number],
    wide: [0.685, 0.865] as [number, number],
  },
  out: [LAST_RATIO, LAST_RATIO + 0.18] as [number, number],
  shrink: 0.2,
  unwords: [LAST_RATIO, LAST_RATIO + 0.15] as [number, number],
  unrows: [
    [LAST_RATIO, LAST_RATIO + 0.1] as [number, number],
    [LAST_RATIO + 0.025, LAST_RATIO + 0.125] as [number, number],
  ] as const,
  shapes: [
    [305.94 / 544, 1] as [number, number],
    [439.79 / 544, 439.79 / 544] as [number, number],
    [535.4 / 544, 301.16 / 544] as [number, number],
  ] as const,
  round: 20 / 544,
  ring: {
    count: 22,
    radius: 0.35,
    fill: 0.96,
    tip: 26,
    roll: -8,
    pace: 1,
  },
  shape: [CARD_ASPECT, 1] as [number, number],
}

export const EXPORT_CARD_BASE_KEY = 70000000
const EXPORT_STAGE_KEY = 70000000
const STAGE_BLACK_TEX_IDX = 9 + 2 // lr.indexOf('black') = 2 -> 9 + 2 = 11
const IDENTITY_LENS = { zoom: 1, shift: [0, 0] as [number, number] }
const DEG_TO_RAD = Math.PI / 180

const band = (v: number, [a, b]: [number, number]) => clamp((v - a) / (b - a), 0, 1)
const smooth = (t: number) => t * t * (3 - 2 * t)

export const exportLeaveAngle = (p: number) => (Math.PI / 2) * band(p, EXPORT_SPEC.leave) ** 2
export const exportEnterAngle = (p: number) =>
  -(Math.PI / 2) * (1 - band(p, EXPORT_SPEC.enter)) ** 2
export const exportMorphValue = (p: number) =>
  smooth(band(p, EXPORT_SPEC.formats.square)) + smooth(band(p, EXPORT_SPEC.formats.wide))
export const exportOutValue = (p: number) => smooth(band(p, EXPORT_SPEC.out))

export function interpolateExportShape(f: number): [number, number] {
  const idx = Math.max(0, Math.min(1, Math.floor(f)))
  const a = EXPORT_SPEC.shapes[idx]!
  const b = EXPORT_SPEC.shapes[idx + 1]!
  const t = f - idx
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

export function exportAspectBox(
  f: number,
  frameRect: { left: number; top: number; width: number; height: number }
) {
  const [w, h] = interpolateExportShape(f).map((s) => s * frameRect.height) as [number, number]
  return {
    left: frameRect.left + (frameRect.width - w) / 2,
    top: frameRect.top + (frameRect.height - h) / 2,
    width: w,
    height: h,
  }
}

function ringCardPose(
  idx: number,
  p: number,
  scale: number,
  frameRect: { left: number; top: number; width: number; height: number },
  view: { width: number; height: number }
) {
  const ring = EXPORT_SPEC.ring
  const qSpin = quatFromAxisAngleVec([0, exportEnterAngle(p), 0])
  const qTilt = quatMul(
    quatFromAxisAngleVec([0, 0, ring.roll * DEG_TO_RAD]),
    quatFromAxisAngleVec([ring.tip * DEG_TO_RAD, 0, 0])
  )
  const r = ring.radius * frameRect.height * scale
  const theta = (2 * Math.PI * idx) / ring.count + 2 * Math.PI * ring.pace * p
  const local = quatRotate(qSpin, quatRotate(qTilt, [r * Math.sin(theta), 0, r * Math.cos(theta)]))
  return {
    p: local,
    at: [
      frameRect.left + frameRect.width / 2 - view.width / 2 + local[0],
      view.height / 2 - (frameRect.top + frameRect.height / 2) + local[1],
      local[2],
    ] as [number, number, number],
    q: quatMul(qSpin, quatMul(qTilt, quatFromAxisAngleVec([0, theta, 0]))),
  }
}

export function computeExportScene(
  p: number,
  frameRect: { left: number; top: number; width: number; height: number },
  view: { width: number; height: number },
  jelly = { f: exportMorphValue(p), out: exportOutValue(p) }
): { cards: CardPose[]; cut: { left: number; top: number; width: number; height: number } } | null {
  if (p < EXPORT_SPEC.enter[0]) return null

  const ring = EXPORT_SPEC.ring
  const box = exportAspectBox(jelly.f, frameRect)
  const out = exportOutValue(p)
  const alpha = 1 - out
  const scale = 1 - EXPORT_SPEC.shrink * jelly.out
  const scaledHeight = frameRect.height * scale
  const enterY = exportEnterAngle(p)
  const qEnter = quatFromAxisAngleVec([0, enterY, 0])
  const centerAt: [number, number, number] = [
    box.left + box.width / 2 - view.width / 2,
    view.height / 2 - (box.top + box.height / 2),
    0,
  ]

  const radius = ring.radius * scaledHeight
  const cardWidth = (ring.fill * 2 * Math.PI * radius) / ring.count
  const cardHeight = cardWidth / EXPORT_SPEC.shape[0]
  const flingDist = Math.hypot(view.width, view.height)

  const ringCards = Array.from({ length: ring.count }, (_, idx): CardPose => {
    const item = ringCardPose(idx, p, scale, frameRect, view)
    const pose: CardPose = {
      ...makeBasePose(EXPORT_CARD_BASE_KEY + 1 + idx, idx % 9, item.at, item.q, cardHeight),
      lens: IDENTITY_LENS,
      shape: EXPORT_SPEC.shape,
      bend: -cardWidth / radius,
    }
    if (out <= 0) return { ...pose, clip: 2 }
    const dist = Math.hypot(item.p[0], item.p[1]) || 1
    const away: [number, number, number] = [
      item.at[0] + (item.p[0] / dist) * flingDist,
      item.at[1] + (item.p[1] / dist) * flingDist,
      item.at[2],
    ]
    return {
      ...pose,
      at: [lerp(item.at[0], away[0], out), lerp(item.at[1], away[1], out), item.at[2]],
    }
  })
    .filter((c) => {
      const proj = FOCAL_LEN / (FOCAL_LEN - c.at[2])
      return (
        Math.abs(c.at[0] * proj) < view.width / 2 + c.size * proj &&
        Math.abs(c.at[1] * proj) < view.height / 2 + c.size * proj
      )
    })
    .sort((a, b) => a.at[2] - b.at[2] || a.key - b.key)

  const boxW = box.width * scale
  const boxH = box.height * scale
  const rotW = boxW * Math.abs(Math.cos(enterY))
  const cx = box.left + box.width / 2
  const cy = box.top + box.height / 2
  const cut = { left: cx - rotW / 2, top: cy - boxH / 2, width: rotW, height: boxH }

  if (alpha < 0.002) {
    return {
      cards: ringCards,
      cut: { ...cut, width: 0, height: 0 },
    }
  }

  return {
    cards: [
      {
        ...makeBasePose(EXPORT_STAGE_KEY, STAGE_BLACK_TEX_IDX, centerAt, qEnter, boxH),
        lens: IDENTITY_LENS,
        shape: [boxW / boxH, 1],
        corner: (EXPORT_SPEC.round * scaledHeight) / boxW,
        shows: alpha,
      },
      ...ringCards,
    ],
    cut,
  }
}
