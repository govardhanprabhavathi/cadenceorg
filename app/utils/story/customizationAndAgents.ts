import {
  CARD_ASPECT,
  FOCAL_LEN,
  angleDelta,
  lerp,
  clamp,
  quatFromAxisAngleVec,
  quatMul,
  quatRotate,
  smoothstep,
  type CardLens,
  type CardPose,
  type Quat,
} from './math'
import { SECTION_LENGTHS } from './timeline'

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

const AGENTS_TO_PANEL_STEP = 1.5 / SECTION_LENGTHS.step

export const PANEL_SPEC = {
  panel: 755 / 698,
  shot: [680.4 / 755, 2880 / 1536] as [number, number],
  corners: {
    panel: 20 / 755,
    shot: 12 / 680.4,
  },
  stage: [1037 / 2880, 152 / 1536, 726 / 2880, 1026 / 1536] as [number, number, number, number],
  track: [632 / 2880, 1400 / 1536, 1536 / 2880, 104 / 1536] as [number, number, number, number],
  rises: [0, 0.3] as [number, number],
  sets: [-2 + 0 * AGENTS_TO_PANEL_STEP, -2 + 0.34 * AGENTS_TO_PANEL_STEP] as [number, number],
  takes: 0.22 * AGENTS_TO_PANEL_STEP,
  stack: { fit: 0.86 },
  zone: { lights: [0.5, 0.9] as [number, number], goes: 0.2 },
  lays: [0.1, 0.5] as [number, number],
  lane: { card: 0.62, gap: 0.06, hold: 0.25, moves: 6 },
  zooms: [1, 1.4] as [number, number],
  fill: 0.86,
  back: [3, 3.3] as [number, number],
  backs: [
    [2.05, 2.3],
    [2.37, 2.62],
    [2.69, 2.94],
  ] as [number, number][],
  push: [3.35, 3.65] as [number, number],
  rosette: { card: 0.32, out: 0.18 },
  spins: [3.55, 4.4] as [number, number],
  spin: 60,
  rests: [4.1, 4.9] as [number, number],
  walls: [4.2, 5] as [number, number],
  wall: { card: 370.8 / 1080, gap: 27 / 1080, columns: 5, rows: 5, speed: 0.5, gathers: 0.6 },
  unfills: [4.2, 4.7] as [number, number],
  deep: [7, 8.8] as [number, number],
  agents: {
    moves: 0.01,
    undeep: [0.02, 0.2] as [number, number],
    grow: [0.29, 0.42] as [number, number],
    opens: [0.36, 0.48] as [number, number],
    fades: 0.02,
    turns: [
      { types: [0.3, 0.36], sends: [0.36, 0.4], replies: [0.48, 0.5], changes: [0.5, 0.55] },
      { types: [0.52, 0.58], sends: [0.59, 0.62], replies: [0.62, 0.64], changes: [0.64, 0.7] },
      { types: [0.68, 0.74], sends: [0.75, 0.78], replies: [0.78, 0.8], changes: [0.8, 0.86] },
      { types: [0.85, 0.9], sends: [0.91, 0.94], replies: [0.94, 0.96], changes: [0.96, 0.99] },
    ] as const,
    ring: { count: 16, radius: 0.36, card: 0.17, tilt: [50, -28] as [number, number], pace: 3 },
    carousel: { count: 10, radius: 0.32, card: 0.22, tilt: 8, lift: 0.05, pace: 1.2 },
    whip: 1.8,
  },
}

export const EDITOR_SPEC = {
  aspect: 1440 / 900,
  stage: [458.125 / 1440, 76 / 900, 483.75 / 1440, 645 / 900] as [number, number, number, number],
  sound: [473.125 / 1440, 76 / 900, 453.75 / 1440, 605 / 900] as [number, number, number, number],
  corner: 8 / 868,
}

export const stepAtAgentTime = (t: number) =>
  4 + (SECTION_LENGTHS.wall + SECTION_LENGTHS.distort + t * SECTION_LENGTHS.agents) / SECTION_LENGTHS.step

export const PANEL_TEXTURE_NAMES = [
  'panel-dark',
  'shot',
  'black',
  'drop',
  'drop-lit',
  'cream',
  'purple',
  'red',
  'editor-2',
  'editor-3',
  'editor-4',
  'editor-5',
  'editor-6',
] as const

export const PANEL_TEX_INDEX = Object.fromEntries(
  PANEL_TEXTURE_NAMES.map((name, i) => [name, 9 + i])
) as Record<(typeof PANEL_TEXTURE_NAMES)[number], number>

const BACK_COLOR_NAMES = ['cream', 'purple', 'red'] as const
const PANEL_KEY_BASE = 90000000
const WALL_MORE_KEY_BASE = 80000000
const CARD_SHAPE: [number, number] = [CARD_ASPECT, 1]
const STAGE_ASPECT_SCALE = (PANEL_SPEC.stage[2] * PANEL_SPEC.shot[1]) / PANEL_SPEC.stage[3]
const IDENTITY_LENS: CardLens = { zoom: 1, shift: [0, 0] }

const JELLY = {
  size: 0.06,
  turn: 3,
  bend: 0.25,
  swings: 40,
  dies: 12,
  settles: 0.25,
}

const jellyAt = (over: number) =>
  over > 0
    ? Math.exp(-JELLY.dies * over) * Math.sin(JELLY.swings * over) * (1 - smoothstep(0, JELLY.settles, over))
    : 0

const quintic = (x: number) => {
  const t = clamp(x, 0, 1)
  return t * t * t * (t * (6 * t - 15) + 10)
}
const band = (v: number, [a, b]: readonly [number, number]) => clamp((v - a) / (b - a), 0, 1)

export const backdropIndex = (step: number) =>
  PANEL_SPEC.backs.reduce((acc, range) => acc + quintic(band(step, range)), 0)

const wrapMod = (x: number, period: number) => x - period * Math.round(x / period)
const rectCenter = (r: Rect): [number, number] => [r.left + r.width / 2, r.top + r.height / 2]
const rectFromCenter = ([cx, cy]: [number, number], w: number, h: number): Rect => ({
  left: cx - w / 2,
  top: cy - h / 2,
  width: w,
  height: h,
})

export function panelShotRect(panel: Rect, aspect = PANEL_SPEC.shot[1]): Rect {
  const w = PANEL_SPEC.shot[0] * panel.width
  return rectFromCenter(rectCenter(panel), w, w / aspect)
}

const subRect = (parent: Rect, [x, y, w, h]: readonly [number, number, number, number]): Rect => ({
  left: parent.left + x * parent.width,
  top: parent.top + y * parent.height,
  width: w * parent.width,
  height: h * parent.height,
})

export const panelTrackRect = (shot: Rect) => subRect(shot, PANEL_SPEC.track)
const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({
  left: lerp(a.left, b.left, t),
  top: lerp(a.top, b.top, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
})

const agentBand = (step: number, range: readonly [number, number]) =>
  band(step, [stepAtAgentTime(range[0]), stepAtAgentTime(range[1])])

export interface AgentsRects {
  frame: Rect
  shot: Rect
  panel: Rect
  picture: Rect
}

function editorPictureMeta(step: number, agents?: AgentsRects) {
  if (agents && step >= stepAtAgentTime(PANEL_SPEC.agents.moves)) {
    return {
      aspect: EDITOR_SPEC.aspect,
      stage: EDITOR_SPEC.stage,
      key: PANEL_KEY_BASE + 10,
      texture: 'editor-2' as const,
      corner: EDITOR_SPEC.corner,
    }
  }
  return {
    aspect: PANEL_SPEC.shot[1],
    stage: PANEL_SPEC.stage,
    key: PANEL_KEY_BASE + 1,
    texture: 'shot' as const,
    corner: PANEL_SPEC.corners.shot,
  }
}

function evaluateAgentsOpen(step: number, agents: AgentsRects, box: { shot: Rect; frame: Rect }) {
  const ag = PANEL_SPEC.agents
  const opens = quintic(agentBand(step, ag.opens))
  const { shot, frame } = box
  const pic = lerpRect(shot, agents.picture, opens)

  const expandedFrame = (pad: number): Rect => {
    const dl = shot.left - frame.left - pad
    const dt = shot.top - frame.top - pad
    const dr = frame.left + frame.width - pad - (shot.left + shot.width)
    const db = frame.top + frame.height - pad - (shot.top + shot.height)
    return {
      left: pic.left - dl * (1 - opens),
      top: pic.top - dt * (1 - opens),
      width: pic.width + (dl + dr) * (1 - opens),
      height: pic.height + (dt + db) * (1 - opens),
    }
  }

  const layers: Array<{ key: number; texture: (typeof PANEL_TEXTURE_NAMES)[number]; shows: number }> = [
    { key: PANEL_KEY_BASE + 10, texture: 'editor-2', shows: 1 },
  ]
  for (const [idx, turn] of ag.turns.entries()) {
    const start = turn.changes[0]
    if (step < stepAtAgentTime(start)) break
    layers.push({
      key: PANEL_KEY_BASE + 11 + idx,
      texture: `editor-${3 + idx}` as (typeof PANEL_TEXTURE_NAMES)[number],
      shows: quintic(agentBand(step, [start, start + ag.fades])),
    })
  }

  const lastTurn = ag.turns[3].changes
  const soundT = quintic(agentBand(step, [lastTurn[0] + ag.fades, lastTurn[1]]))

  return {
    picture: pic,
    stage: subRect(
      pic,
      EDITOR_SPEC.stage.map((v, i) => lerp(v, EDITOR_SPEC.sound[i]!, soundT)) as [
        number,
        number,
        number,
        number,
      ]
    ),
    panel: expandedFrame(0),
    cut: expandedFrame(0),
    rounded: lerp(PANEL_SPEC.corners.panel * frame.width, EDITOR_SPEC.corner * pic.width, opens),
    covered: opens >= 1,
    layers: layers.slice(Math.max(0, layers.findLastIndex((l) => l.shows >= 1))),
    corner: EDITOR_SPEC.corner,
  }
}

function buildEditorTransform(
  view: { width: number; height: number },
  panel: Rect,
  comes: number,
  step: number,
  agents?: AgentsRects
) {
  const s = PANEL_SPEC
  const down = (1 - quintic(band(comes, s.rises))) * (view.height - panel.top + 24)
  const pic = editorPictureMeta(step, agents)
  const shot = panelShotRect(panel, pic.aspect)
  const stage = subRect(shot, pic.stage)
  const fillScale = (s.fill * panel.height) / stage.height
  const [stCx, stCy] = rectCenter(stage)
  const [pCx, pCy] = rectCenter(panel)
  const fitRatio =
    fillScale > 1 ? Math.min(1, Math.max(0, (panel.height / shot.height - 1) / (fillScale - 1))) : 0

  const backT = quintic(band(step, s.back)) * (1 - quintic(band(step, s.rests)))
  const nearT =
    quintic(band(step, s.zooms)) *
    (1 - (1 - fitRatio) * quintic(band(step, s.back))) *
    (1 - quintic(band(step, s.rests)))
  const anchorY = pCy - (lerp(stCy, pCy, fitRatio) + (rectCenter(shot)[1] - stCy) * lerp(1, fillScale, fitRatio))

  const coverScale = Math.max(view.width / stage.width, view.height / stage.height)
  const undeepRange = s.agents.undeep.map(stepAtAgentTime) as [number, number]
  const zoomPower = quintic(band(step, s.deep)) * (1 - quintic(band(step, undeepRange)))
  const deepZoom = coverScale ** zoomPower
  const zoomOriginX = coverScale === 1 ? stCx : (view.width / 2 - stCx * coverScale) / (1 - coverScale)
  const zoomOriginY = coverScale === 1 ? stCy : (view.height / 2 - stCy * coverScale) / (1 - coverScale)
  const applyDeep = ([px, py]: [number, number]): [number, number] => [
    zoomOriginX + (px - zoomOriginX) * deepZoom,
    zoomOriginY + (py - zoomOriginY) * deepZoom,
  ]

  const growT = agents ? quintic(band(step, s.agents.grow.map(stepAtAgentTime) as [number, number])) : 0
  const [shCx, shCy] = rectCenter(shot)
  const [agCx, agCy] = agents ? rectCenter(agents.shot) : [shCx, shCy]
  const agRatio = lerp(1, agents ? agents.shot.width / shot.width : 1, growT)
  const lerpCx = lerp(shCx, agCx, growT)
  const lerpCy = lerp(shCy, agCy, growT)
  const scale = lerp(1, fillScale, nearT) * deepZoom * agRatio
  const [ox, oy] = applyDeep([lerp(stCx, pCx, nearT), lerp(stCy, pCy, nearT) + anchorY * backT + down])
  const finalCx = lerpCx + (ox - shCx) * agRatio
  const finalCy = lerpCy + (oy - shCy) * agRatio

  const toScreen = ([px, py]: [number, number]): [number, number] => [
    finalCx + (px - stCx) * scale,
    finalCy + (py - stCy) * scale,
  ]
  const fromScreen = ([sx, sy]: [number, number]): [number, number] => [
    stCx + (sx - finalCx) / scale,
    stCy + (sy - finalCy) / scale,
  ]
  const mapRect = (r: Rect) => {
    const [cx, cy] = toScreen(rectCenter(r))
    return rectFromCenter([cx, cy], r.width * scale, r.height * scale)
  }

  const late =
    agents && step >= stepAtAgentTime(s.agents.opens[0])
      ? evaluateAgentsOpen(step, agents, {
          shot: lerpRect(shot, agents.shot, growT),
          frame: lerpRect(agents.panel, agents.frame, growT),
        })
      : null

  if (late) {
    const lateScale = late.stage.height / stage.height
    const [lcx, lcy] = rectCenter(late.stage)
    const mapLatePt = ([px, py]: [number, number]): [number, number] => [
      lcx + (px - stCx) * lateScale,
      lcy + (py - stCy) * lateScale,
    ]
    return {
      down,
      near: nearT,
      scale: lateScale,
      to: mapLatePt,
      from: ([sx, sy]: [number, number]): [number, number] => [
        stCx + (sx - lcx) / lateScale,
        stCy + (sy - lcy) / lateScale,
      ],
      map: (r: Rect) => {
        const [cx, cy] = mapLatePt(rectCenter(r))
        return rectFromCenter([cx, cy], r.width * lateScale, r.height * lateScale)
      },
      panelled: () => late.panel,
      late,
      pic,
      shot,
      stage,
    }
  }

  return {
    down,
    near: nearT,
    scale,
    to: toScreen,
    from: fromScreen,
    map: mapRect,
    panelled: (r: Rect) => {
      const [cx, cy] = applyDeep(rectCenter(r))
      const base = rectFromCenter([cx, cy], r.width * deepZoom, r.height * deepZoom)
      if (!agents || growT <= 0) return base
      return lerpRect(base, agents.frame, growT)
    },
    late: null,
    pic,
    shot,
    stage,
  }
}

export function interpolatePanelRest(panel: Rect, frame: Rect, step: number, agents?: AgentsRects): Rect {
  if (agents && step >= stepAtAgentTime(PANEL_SPEC.agents.moves)) return agents.panel
  const t = quintic(band(step, PANEL_SPEC.rests))
  return lerpRect(panel, frame, t)
}

export function evaluateEditorLayout(
  view: { width: number; height: number },
  panel: Rect,
  comes: number,
  step: number,
  agents?: AgentsRects
) {
  const xform = buildEditorTransform(view, panel, comes, step, agents)
  const late = xform.late
  return {
    panel: xform.panelled({ ...panel, top: panel.top + xform.down }),
    shot: late ? late.picture : xform.map(xform.shot),
    stage: late ? late.stage : xform.map(xform.stage),
    track: xform.map(panelTrackRect(xform.shot)),
    layers: late?.layers ?? [{ key: xform.pic.key, texture: xform.pic.texture, shows: 1 }],
    picture: (late ? late.layers.at(-1)!.texture : xform.pic.texture),
    corner: late ? late.corner : xform.pic.corner,
    covered: late?.covered ?? false,
    cut: late?.cut ?? null,
    rounded: late?.rounded ?? 0,
  }
}

function intersectRects(a: Rect, b: Rect): Rect {
  const left = Math.max(a.left, b.left)
  const top = Math.max(a.top, b.top)
  return {
    left,
    top,
    width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left),
    height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top),
  }
}

export function computePanelCut(
  view: { width: number; height: number },
  panel: Rect,
  comes: number,
  step: number,
  agents?: AgentsRects
) {
  const layout = evaluateEditorLayout(view, panel, comes, step, agents)
  const cut = layout.cut ?? layout.panel
  return {
    cut,
    field: intersectRects(layout.stage, cut),
    round: layout.cut ? layout.rounded : PANEL_SPEC.corners.panel * layout.panel.width,
  }
}

function laneOffsetAt(step: number): number {
  const { moves, hold } = PANEL_SPEC.lane
  const raw = band(step, [PANEL_SPEC.lays[1], 3]) * moves
  const i = Math.min(Math.floor(raw), moves - 1)
  return i + quintic((raw - i) / (1 - hold))
}

function cardsBoundingBox(cards: Array<{ x: number; y: number; turn: number; size: number }>, shape: [number, number]): Rect {
  const xs: number[] = []
  const ys: number[] = []
  for (const c of cards) {
    const hw = (c.size * shape[0]) / 2
    const hh = (c.size * shape[1]) / 2
    const cos = Math.cos(c.turn)
    const sin = Math.sin(c.turn)
    for (const [ux, uy] of [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ] as const) {
      xs.push(c.x + ux * cos + uy * sin)
      ys.push(c.y - ux * sin + uy * cos)
    }
  }
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  return { left: minX, top: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY }
}

function assignMoreWallTiles(occupied: Map<string, number>, cols: number, rows: number) {
  const halfC = (cols - 1) / 2
  const halfR = (rows - 1) / 2
  const key = (c: number, r: number) => `${c} ${r}`
  const grid = new Map(occupied)
  const counts = Array.from({ length: 9 }, (_, i) => [...occupied.values()].filter((v) => v === i).length)
  const out: Array<{ col: number; row: number; picture: number }> = []
  const coords: Array<[number, number]> = []
  for (let c = -halfC; c <= halfC; c++) {
    for (let r = -halfR; r <= halfR; r++) coords.push([c, r])
  }
  coords.sort(
    (a, b) =>
      Math.max(Math.abs(a[0]), Math.abs(a[1])) - Math.max(Math.abs(b[0]), Math.abs(b[1])) ||
      a[1] - b[1] ||
      a[0] - b[0]
  )
  for (const [c, r] of coords) {
    if (grid.has(key(c, r))) continue
    const neighbors = new Set<number>()
    for (const dc of [-1, 0, 1]) {
      for (const dr of [-1, 0, 1]) {
        const nr = ((r + dr + halfR + rows) % rows) - halfR
        const val = grid.get(key(c + dc, nr))
        if (val !== undefined) neighbors.add(val)
      }
    }
    let pick = -1
    for (let p = 0; p < 9; p++) {
      if (!neighbors.has(p) && (pick < 0 || counts[p]! < counts[pick]!)) pick = p
    }
    if (pick < 0) pick = (c + r + 36) % 9
    grid.set(key(c, r), pick)
    counts[pick]!++
    out.push({ col: c, row: r, picture: pick })
  }
  return out
}

export function computeCustomizationCards(
  cards: CardPose[],
  view: { width: number; height: number },
  panel: Rect,
  comes: number,
  step: number,
  agents?: AgentsRects
): CardPose[] {
  const s = PANEL_SPEC
  const n = cards.length
  const lastIdx = n - 1
  const xform = buildEditorTransform(view, panel, comes, step, agents)
  const layout = evaluateEditorLayout(view, panel, comes, step, agents)
  const stage = xform.stage
  const [stCx, stCy] = rectCenter(stage)

  const makeCard = (
    [sx, sy]: [number, number],
    size: number,
    q: Quat,
    base: CardPose,
    picture: number,
    clip: number,
    shape: [number, number] = CARD_SHAPE,
    corner = 0
  ): CardPose => ({
    ...base,
    picture,
    at: [sx - view.width / 2, view.height / 2 - sy, 0],
    q,
    size,
    shape,
    corner,
    bend: 0,
    flutter: 0,
    tube: null,
    drum: undefined,
    felt: undefined,
    shows: 1,
    haze: 0,
    clip,
    lens: IDENTITY_LENS,
  })

  const idQ: Quat = [0, 0, 0, 1]
  const refCard = cards[0]!
  const makeOverlay = (
    idOffset: number,
    rect: Rect,
    texIdx: number,
    clip: number,
    corner = 0
  ): CardPose => ({
    ...makeCard(
      rectCenter(rect),
      rect.height,
      idQ,
      refCard,
      texIdx,
      clip,
      [rect.width / rect.height, 1],
      corner
    ),
    key: PANEL_KEY_BASE + idOffset,
  })

  const overlays: CardPose[] = [
    makeOverlay(0, layout.panel, PANEL_TEX_INDEX['panel-dark'], 0, s.corners.panel),
    ...layout.layers.map((layer) => ({
      ...makeOverlay(layer.key - PANEL_KEY_BASE, layout.shot, PANEL_TEX_INDEX[layer.texture], 1, layout.corner),
      shows: layer.shows,
    })),
    makeOverlay(2, layout.stage, PANEL_TEX_INDEX.black, 2),
  ]

  const delayAt = (i: number) => lerp(s.sets[0], s.sets[1], i / lastIdx)
  const litStart = delayAt(0) + s.takes
  const dropLit = quintic(band(band(step, [delayAt(0), litStart]), s.zone.lights))
  const dropGone = quintic(band(step, [litStart, litStart + s.zone.goes]))

  if (dropGone < 1) {
    overlays.push({ ...makeOverlay(3, layout.stage, PANEL_TEX_INDEX.drop, 2), shows: 1 - dropGone })
    if (dropLit > 0) {
      overlays.push({
        ...makeOverlay(7, layout.stage, PANEL_TEX_INDEX['drop-lit'], 2),
        shows: dropLit * (1 - dropGone),
      })
    }
  }

  let coverIdx = -1
  const pushCover = (idOff: number, range: readonly [number, number], texIdx: number) => {
    const t = quintic(band(step, range))
    if (t >= 1) coverIdx = overlays.length
    if (t > 0) {
      overlays.push(
        makeOverlay(
          idOff,
          { ...layout.stage, top: layout.stage.top + (1 - t) * layout.stage.height },
          texIdx,
          2
        )
      )
    }
  }
  for (const [idx, range] of s.backs.entries()) {
    pushCover(4 + idx, range, PANEL_TEX_INDEX[BACK_COLOR_NAMES[idx]!])
  }
  pushCover(8, s.unfills, PANEL_TEX_INDEX.black)

  const pad = 0.5 * s.corners.panel * layout.panel.width
  const coversScreen = (r: Rect, inset: number) =>
    r.left + inset <= 0.5 &&
    r.top + inset <= 0.5 &&
    r.left + r.width - inset >= view.width - 0.5 &&
    r.top + r.height - inset >= view.height - 0.5

  const visibleOverlays = overlays.filter((item, idx) => {
    const hiddenByCover = idx < coverIdx && item.key >= PANEL_KEY_BASE + 2 && item.key <= PANEL_KEY_BASE + 8
    const hiddenByFullStage =
      (item.key <= PANEL_KEY_BASE + 1 ||
        (item.key >= PANEL_KEY_BASE + 10 && item.key <= PANEL_KEY_BASE + 14)) &&
      coversScreen(layout.stage, 0) &&
      coversScreen(layout.panel, pad) &&
      coverIdx >= 0
    const hiddenPanel = item.key === PANEL_KEY_BASE && layout.covered
    return !(hiddenByCover || hiddenByFullStage || hiddenPanel)
  })

  const halfW = view.width / 2
  const halfH = view.height / 2
  const flatCards = cards.map((c) => ({
    x: halfW + c.at[0],
    y: halfH - c.at[1],
    turn: 2 * Math.atan2(c.q[2], c.q[3]),
    size: c.size,
  }))
  const box = cardsBoundingBox(flatCards, CARD_SHAPE)
  const stackFit = s.stack.fit * Math.min(stage.width / box.width, stage.height / box.height)
  const [boxCx, boxCy] = rectCenter(box)

  const laysT = quintic(band(step, s.lays))
  const laneCardH = s.lane.card * stage.height
  const laneCardW = laneCardH * CARD_SHAPE[0]
  const laneStep = laneCardW + s.lane.gap * stage.width
  const laneMid = lastIdx + laneOffsetAt(step)
  const pushShift = stage.width + laneStep + laneCardW / 2
  const pushT = quintic(band(step, s.push))
  const isLaneHero = (i: number) => Math.abs(wrapMod(i - lastIdx - laneOffsetAt(3), n)) <= 1
  const rosetteIdx = cards.map((_, i) => i).filter((i) => !isLaneHero(i))
  const rosetteSpin = ((s.spin * Math.PI) / 180) * quintic(band(step, s.spins))
  const pushJelly = jellyAt((step - s.push[1]) / AGENTS_TO_PANEL_STEP)

  const cardInStage = (idx: number) => {
    if (step > s.push[0] && rosetteIdx.includes(idx)) {
      const k = rosetteIdx.indexOf(idx)
      const theta = (2 * Math.PI * k) / rosetteIdx.length + rosetteSpin
      const r = s.rosette.out * stage.height
      return {
        at: [stCx + r * Math.sin(theta) + (1 - pushT) * pushShift, stCy - r * Math.cos(theta)] as [
          number,
          number,
        ],
        size: s.rosette.card * stage.height * (1 + JELLY.size * pushJelly),
        turn: -theta + ((JELLY.turn * Math.PI) / 180) * pushJelly,
        clip: 2,
        bend: JELLY.bend * pushJelly,
      }
    }

    const fc = flatCards[idx]!
    const target: [number, number] = [stCx + (fc.x - boxCx) * stackFit, stCy + (fc.y - boxCy) * stackFit]
    const delay = delayAt(idx)
    const riseU = quintic((step - delay) / s.takes)
    if (riseU < 1) {
      const [px, py] = xform.from([
        lerp(fc.x, target[0], riseU),
        lerp(fc.y, target[1], riseU) + 0.18 * view.height * Math.sin(Math.PI * riseU),
      ])
      return {
        at: [px, py] as [number, number],
        size: lerp(fc.size, fc.size * stackFit, riseU) / xform.scale,
        turn: fc.turn,
        clip: 0,
        bend: 0,
      }
    }

    const landJ = jellyAt((step - delay - s.takes) / AGENTS_TO_PANEL_STEP)
    const lanePos: [number, number] = [stCx + wrapMod(idx - laneMid, n) * laneStep - pushT * pushShift, stCy]
    return {
      at: [lerp(target[0], lanePos[0], laysT), lerp(target[1], lanePos[1], laysT)] as [number, number],
      size: lerp(fc.size * stackFit * (1 + JELLY.size * landJ), laneCardH, laysT),
      turn: (fc.turn + ((JELLY.turn * Math.PI) / 180) * landJ) * (1 - laysT),
      clip: 2,
      bend: JELLY.bend * landJ * (1 - laysT),
    }
  }

  const W = s.wall
  const wallUnit =
    (stage.height * Math.max(view.width, STAGE_ASPECT_SCALE * view.height)) /
    Math.max(view.width / (stage.width / stage.height), view.height)
  const wCardW = W.card * wallUnit
  const wCardH = wCardW / CARD_SHAPE[0]
  const wPitchX = wCardW + W.gap * wallUnit
  const wPitchY = wCardH + W.gap * wallUnit
  const wallOffsetAt = (t: number) => {
    const u = t - s.walls[0]
    return u > 0 ? W.speed * u * quintic(u / W.gathers) : 0
  }
  const wallOff = wallOffsetAt(step)
  const wallCell = (col: number, row: number, off = wallOff): [number, number] => [
    stCx + col * wPitchX,
    stCy + wrapMod((row + (col & 1 ? 1 : -1) * off) * wPitchY, W.rows * wPitchY),
  ]
  const wallT = quintic(band(step, s.walls))
  const rosetteSpinAtWall = ((s.spin * Math.PI) / 180) * quintic(band(s.walls[0], s.spins))

  let wallGrid: {
    deck: Map<number, [number, number]>
    more: Array<{ col: number; row: number; picture: number }>
  } | null = null

  if (step > s.walls[0]) {
    const deck = new Map<number, [number, number]>()
    const heroCol = (i: number) => wrapMod(i - lastIdx - laneOffsetAt(3), n)
    for (const i of cards.map((_, idx) => idx).filter(isLaneHero)) {
      deck.set(i, [-1, Math.round(heroCol(i))])
    }
    const rUnit = (W.card + W.gap) * STAGE_ASPECT_SCALE
    const rPitchY = (W.card / CARD_SHAPE[0] + W.gap) * STAGE_ASPECT_SCALE
    const pairs = rosetteIdx
      .flatMap((idx, k) => {
        const theta = (2 * Math.PI * k) / rosetteIdx.length + rosetteSpinAtWall
        const rx = s.rosette.out * Math.sin(theta)
        const ry = -s.rosette.out * Math.cos(theta)
        return [0, 1].flatMap((col) =>
          [-1, 0, 1].map((row) => ({
            i: idx,
            col,
            row,
            d: Math.round(Math.hypot(rx - col * rUnit, ry - row * rPitchY) * 1e6),
          }))
        )
      })
      .sort((a, b) => a.d - b.d || a.i - b.i || a.col - b.col || a.row - b.row)
    for (const p of pairs) {
      if (!deck.has(p.i) && ![...deck.values()].some(([c, r]) => c === p.col && r === p.row)) {
        deck.set(p.i, [p.col, p.row])
      }
    }
    wallGrid = {
      deck,
      more: assignMoreWallTiles(
        new Map([...deck].map(([i, [c, r]]) => [`${c} ${r}`, cards[i]!.picture])),
        W.columns,
        W.rows
      ),
    }
  }

  if (wallGrid && agents && step >= stepAtAgentTime(s.agents.turns[0].changes[0])) {
    return [...visibleOverlays, ...buildAgentsRings(wallGrid)]
  }

  const result: CardPose[] = []
  for (const [idx, c] of cards.entries()) {
    const st = cardInStage(idx)
    if (!wallGrid) {
      result.push({
        ...makeCard(xform.to(st.at), st.size * xform.scale, quatFromAxisAngleVec([0, 0, st.turn]), c, c.picture, st.clip),
        bend: st.bend,
      })
      continue
    }
    const [col, row] = wallGrid.deck.get(idx)!
    const wt = wallCell(col, row)
    const at = xform.to([lerp(st.at[0], wt[0], wallT), lerp(st.at[1], wt[1], wallT)])
    const k = rosetteIdx.indexOf(idx)
    const rAng = step > s.push[0] && k >= 0 ? -((2 * Math.PI * k) / rosetteIdx.length + rosetteSpinAtWall) : 0
    const turn = lerp(st.turn, rAng + angleDelta(rAng, 0), wallT)
    result.push(makeCard(at, lerp(st.size, wCardH, wallT) * xform.scale, quatFromAxisAngleVec([0, 0, turn]), c, c.picture, 2))
  }

  if (wallGrid) {
    for (const { col, row, picture } of wallGrid.more) {
      result.push({
        ...makeCard(xform.to(wallCell(col, row)), wCardH * xform.scale, idQ, refCard, picture, 2),
        key: WALL_MORE_KEY_BASE + (col + 50) * 100 + (row + 50),
      })
    }
  }

  return [...visibleOverlays, ...result]

  function buildAgentsRings(grid: NonNullable<typeof wallGrid>): CardPose[] {
    const ag = s.agents
    const h = stage.height
    const spinClock = (step - stepAtAgentTime(0)) / (stepAtAgentTime(1) - stepAtAgentTime(0))
    const [ringT, carouselT, whipT] = ([0, 1, 2] as const).map((i) =>
      quintic(agentBand(step, ag.turns[i].changes))
    ) as [number, number, number]
    const freezeOff = wallOffsetAt(stepAtAgentTime(ag.turns[0].changes[0]))

    const flat = (pos: [number, number]) => ({ at: pos, z: 0, size: wCardH, q: idQ })
    const items = [
      ...cards.map((c, idx) => {
        const [col, row] = grid.deck.get(idx)!
        return { card: c, picture: c.picture, key: c.key, from: flat(wallCell(col, row, freezeOff)) }
      }),
      ...grid.more.map((m) => ({
        card: refCard,
        picture: m.picture,
        key: WALL_MORE_KEY_BASE + (m.col + 50) * 100 + (m.row + 50),
        from: flat(wallCell(m.col, m.row, freezeOff)),
      })),
    ]

    const dist = (it: (typeof items)[number]) =>
      Math.round((Math.hypot(it.from.at[0] - stCx, it.from.at[1] - stCy) / h) * 1e6)
    const ang = (it: (typeof items)[number]) => Math.atan2(it.from.at[0] - stCx, stCy - it.from.at[1])
    const ringItems = [...items]
      .sort((a, b) => dist(a) - dist(b) || a.key - b.key)
      .slice(0, ag.ring.count)
      .sort((a, b) => ang(a) - ang(b) || a.key - b.key)
    const carouselItems = ringItems.slice(0, ag.carousel.count)
    const extraCard = { card: refCard, picture: 4, key: WALL_MORE_KEY_BASE + 9999, from: flat([stCx, stCy]) }
    const outerRingItems = [...items.filter((it) => !carouselItems.includes(it)), extraCard]

    const DEG = Math.PI / 180
    const ringQAt = (cfg: typeof ag.ring, yaw: number, u: number): Quat =>
      quatMul(
        quatMul(
          quatFromAxisAngleVec([0, 0, cfg.tilt[1] * DEG * u]),
          quatFromAxisAngleVec([cfg.tilt[0] * DEG * u, 0, 0])
        ),
        quatFromAxisAngleVec([0, yaw * u, 0])
      )
    const ringYaw = (idx: number, count: number, cfg: { pace: number }, clk = spinClock) =>
      (2 * Math.PI * idx) / count + 2 * Math.PI * cfg.pace * clk
    const ringYawMod = (idx: number, count: number, cfg: { pace: number }, lockAt: number) =>
      ringYaw(idx, count, cfg) - 2 * Math.PI * Math.round(ringYaw(idx, count, cfg, lockAt) / (2 * Math.PI))

    const sampleRing = (idx: number, count: number, cfg: typeof ag.ring) => {
      const yaw = ringYaw(idx, count, cfg)
      const tiltQ = quatMul(
        quatFromAxisAngleVec([0, 0, cfg.tilt[1] * DEG]),
        quatFromAxisAngleVec([cfg.tilt[0] * DEG, 0, 0])
      )
      const rad = cfg.radius * h
      const p = quatRotate(tiltQ, [rad * Math.sin(yaw), 0, rad * Math.cos(yaw)])
      return {
        at: [stCx + p[0], stCy - p[1]] as [number, number],
        z: p[2],
        size: cfg.card * h,
        q: quatMul(tiltQ, quatFromAxisAngleVec([0, yaw, 0])),
      }
    }

    const sampleCarousel = (idx: number, count: number, cfg: typeof ag.carousel) => {
      const yaw = (2 * Math.PI * idx) / count + 2 * Math.PI * cfg.pace * spinClock
      const px = cfg.radius * h * Math.sin(yaw)
      const pz = cfg.radius * h * Math.cos(yaw)
      const py = -pz * Math.sin(cfg.tilt * DEG) + (idx % 2 ? 1 : -1) * cfg.lift * h
      return { at: [stCx + px, stCy - py] as [number, number], z: pz, size: cfg.card * h, q: idQ }
    }

    const lerpTarget = (
      a: { at: [number, number]; z: number; size: number; q: Quat },
      b: { at: [number, number]; z: number; size: number; q: Quat },
      u: number
    ) => ({
      at: [lerp(a.at[0], b.at[0], u), lerp(a.at[1], b.at[1], u)] as [number, number],
      z: lerp(a.z, b.z, u),
      size: lerp(a.size, b.size, u),
      q: a.q,
    })

    const flingOut = <T extends { at: [number, number] }>(pose: T): T => {
      const dx = pose.at[0] - stCx
      const dy = pose.at[1] - stCy
      const d = Math.hypot(dx, dy) || 1
      return { ...pose, at: [pose.at[0] + (dx / d) * 1.1 * h, pose.at[1] + (dy / d) * 1.1 * h] }
    }

    const shiftX = <T extends { at: [number, number] }>(pose: T, dx: number): T => ({
      ...pose,
      at: [pose.at[0] + dx, pose.at[1]],
    })

    const whipPx = ag.whip * stage.width
    const inWhip = step >= stepAtAgentTime(ag.turns[2].changes[0])
    const [tRing0, tRing1] = [ag.turns[0].changes[0], ag.turns[1].changes[0]]
    const rLen = ringItems.length

    return [...items, ...(inWhip ? [extraCard] : [])]
      .map((item) => {
        const rIdx = ringItems.indexOf(item)
        const cIdx = carouselItems.indexOf(item)
        let pose =
          rIdx >= 0
            ? { ...lerpTarget(item.from, sampleRing(rIdx, rLen, ag.ring), ringT), q: ringQAt(ag.ring, ringYawMod(rIdx, rLen, ag.ring, tRing0), ringT) }
            : lerpTarget(item.from, flingOut(item.from), ringT)

        if (carouselT > 0) {
          pose =
            cIdx >= 0
              ? {
                  ...lerpTarget(pose, sampleCarousel(cIdx, carouselItems.length, ag.carousel), carouselT),
                  q: ringQAt(ag.ring, ringYawMod(rIdx, rLen, ag.ring, tRing1), 1 - carouselT),
                }
              : rIdx >= 0
              ? lerpTarget(pose, flingOut(sampleRing(rIdx, rLen, ag.ring)), carouselT)
              : pose
        }

        if (inWhip) {
          pose =
            cIdx >= 0
              ? shiftX(pose, -whipPx * whipT)
              : shiftX(sampleRing(outerRingItems.indexOf(item), outerRingItems.length, ag.ring), whipPx * (1 - whipT))
        }

        return { o: item, p: pose }
      })
      .map(({ o, p }, n) => ({ o, p, n }))
      .sort((a, b) => a.p.z - b.p.z || a.n - b.n)
      .map(({ o, p }) => {
        const card = makeCard(xform.to(p.at), p.size * xform.scale, p.q, o.card, o.picture, 2)
        return {
          ...card,
          key: o.key,
          at: [card.at[0], card.at[1], p.z * xform.scale],
        }
      })
  }
}
