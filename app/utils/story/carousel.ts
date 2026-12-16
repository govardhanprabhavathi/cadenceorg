import {
  CARD_ASPECT,
  FOCAL_LEN,
  lerp,
  clamp,
  smoothstep,
  quinticEase,
  quatFromAxisAngleVec,
  type CardLens,
  type CardPose,
} from './math'

export const CAROUSEL_SPEC = {
  card: [250, 250 / CARD_ASPECT] as [number, number],
  step: [18, -4] as [number, number],
  turn: 2.5,
  sets: [0, 0.34] as [number, number],
  takes: 0.22,
  dip: 0.18,
  jelly: {
    size: 0.06,
    turn: 3,
    bend: 0.25,
    swings: 40,
    dies: 12,
    settles: 0.25,
  },
  still: 0.81,
}

export const DEFAULT_LENS: CardLens = {
  zoom: 1,
  shift: [0, 0],
}

export const heroCarouselCardWidth = ({ width, height }: { width: number; height: number }) =>
  width > 1024
    ? CAROUSEL_SPEC.card[0] * Math.max(0.75, width / 1440)
    : width > 640 || width > height
    ? 225
    : 150

export function computeRowTargets(view: { width: number; height: number }) {
  const cardW = heroCarouselCardWidth(view)
  const scale = cardW / CAROUSEL_SPEC.card[0]
  const cardH = (cardW * CAROUSEL_SPEC.card[1]) / CAROUSEL_SPEC.card[0]
  return Array.from({ length: 9 }, (_, i) => ({
    x: view.width / 2 + (i - 4) * CAROUSEL_SPEC.step[0] * scale,
    y: view.height / 2 + (i - 4) * CAROUSEL_SPEC.step[1] * scale,
    width: cardW,
    height: cardH,
    turn: -10 + CAROUSEL_SPEC.turn * i,
  }))
}

export function blendHeroCardsToLibraryRow(
  cards: CardPose[],
  lens: CardLens,
  view: { width: number; height: number },
  progress: number
): CardPose[] {
  const spec = CAROUSEL_SPEC
  const targets = computeRowTargets(view)
  const baseShape: [number, number] = [spec.card[0] / spec.card[1], 1]
  const startIdx = 9 - Math.min(9, cards.length)

  return cards.slice(-9).map((card, i) => {
    const slot = startIdx + i
    const target = targets[slot]!
    const cardLens = card.lens ?? lens
    const zDist = Math.max(1, FOCAL_LEN - card.at[2])
    const proj = (cardLens.zoom * FOCAL_LEN) / zDist
    const screenX = view.width / 2 + cardLens.shift[0] + proj * card.at[0]
    const screenY = view.height / 2 + cardLens.shift[1] - proj * card.at[1]
    const currentTurn = (-2 * Math.atan2(card.q[2], card.q[3]) * 180) / Math.PI
    const delay = lerp(spec.sets[0], spec.sets[1], slot / 8)
    const u = quinticEase((progress - delay) / spec.takes)
    const over = progress - delay - spec.takes
    const j = spec.jelly
    const jelly =
      over <= 0
        ? 0
        : Math.exp(-j.dies * over) *
          Math.sin(j.swings * over) *
          (1 - smoothstep(0, j.settles, over))

    const px = lerp(screenX, target.x, u)
    const py = lerp(screenY, target.y, u) + spec.dip * view.height * Math.sin(Math.PI * u)
    const size = lerp(card.size * proj, target.height, u) * (1 + j.size * jelly)
    const deg =
      lerp(currentTurn, target.turn, u) +
      Math.sign(target.turn - currentTurn || 1) * j.turn * jelly
    const [sx, sy] = card.shape ?? baseShape

    return {
      ...card,
      at: [px - view.width / 2, view.height / 2 - py, 0],
      q: quatFromAxisAngleVec([0, 0, (-deg * Math.PI) / 180]),
      size,
      shape: [lerp(sx, baseShape[0], u), lerp(sy, baseShape[1], u)],
      bend: lerp(card.bend, 0, u) + j.bend * jelly,
      flutter: lerp(card.flutter, 0, u),
      shows: lerp(card.shows ?? 1, 1, u),
      haze: lerp(card.haze, 0, u),
      clip: 0,
      lens: DEFAULT_LENS,
    }
  })
}
