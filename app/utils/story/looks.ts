import {
  FOCAL_LEN,
  clamp,
  createRng,
  drumProfile,
  quatFromEuler,
  quatMul,
  quatRotate,
  smoothstep,
  type CardLens,
  type CardPose,
  type Quat,
  type Vec3,
} from './math'
import { convexIntersects } from './sort'
import { decodeAirMap, type AirState } from './paper'

export const WALL_CONF = {
  lens: 2,
  twist: (35 * Math.PI) / 180,
  tilt: (53 * Math.PI) / 180,
  roll: (-6 * Math.PI) / 180,
  size: 0.3,
  shape: Math.SQRT1_2,
  gap: 0.14,
  corner: 0.05,
  slide: 240,
}

export const wallLensDist = () => WALL_CONF.lens * FOCAL_LEN
const WALL_EYE: Vec3 = [0, 0, FOCAL_LEN]

export const baseFrameFromViewport = (w: number, h: number) => {
  const s = Math.max(1, Math.min(w, h))
  return {
    base: { width: (1080 * w) / s, height: (1080 * h) / s },
    zoom: s / 1080,
  }
}

export const aspectShape = (aspect: number): [number, number] =>
  aspect >= 1 ? [1, 1 / aspect] : [aspect, 1]

const fitBoxShape = (w: number, h: number) => {
  const m = Math.max(w, h)
  return { shape: [w / m, h / m] as [number, number], size: m }
}

const atCameraZ = ([x, y, z]: Vec3): Vec3 => [x, y, FOCAL_LEN + z]

function spacedIndices(len: number, nPicts: number): number[] {
  const seq = Array.from({ length: Math.min(len, nPicts) }, (_, i) => i)
  for (let i = nPicts; i < len; i++) {
    const forbidden = new Set([seq[i - 1], i === len - 1 ? seq[0] : -1])
    let pick = -1
    let bestDist = -1
    for (let p = 0; p < nPicts; p++) {
      if (forbidden.has(p)) continue
      let minDist = Infinity
      for (let j = 0; j < seq.length; j++) {
        if (seq[j] === p) minDist = Math.min(minDist, i - j, len - (i - j))
      }
      if (minDist > bestDist) {
        pick = p
        bestDist = minDist
      }
    }
    seq.push(pick)
  }
  return seq
}

function gridAssignments(
  count: number,
  cols: number,
  nPicts: number,
  jitterFn: (idx: number) => number
): number[] {
  const out: number[] = []
  const used = Array(nPicts).fill(0)
  for (let i = 0; i < count; i++) {
    const col = i % cols
    const bad = new Set<number>()
    for (const [dc, dr] of [
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
    ] as const) {
      const nc = col + dc
      const idx = i + dc + dr * cols
      if (nc >= 0 && nc < cols && idx >= 0 && idx < i) bad.add(out[idx]!)
    }
    const start = Math.floor(jitterFn(i) * nPicts)
    let pick = -1
    for (let k = 0; k < nPicts; k++) {
      const cand = (start + k) % nPicts
      if (!bad.has(cand) && (pick < 0 || used[cand]! < used[pick]!)) pick = cand
    }
    out.push(pick)
    used[pick]!++
  }
  return out
}

export interface PresetCard extends CardPose {}

export interface LookPreset {
  framed: boolean
  round?: number
  step?: number
  waits?: boolean
  keeps?: boolean
  soft?: boolean
  start?: number
  pace?: number
  lives: (t: number) => PresetCard[]
  life: (key: number, t: number) => PresetCard | null
  comes: (card: PresetCard, t?: number) => PresetCard
  end: () => Vec3
  rises?: (card: PresetCard) => boolean
  takes?: (card: PresetCard) => boolean
  laid?: (key: number) => number
  hazeAt?: (pos: Vec3) => number
}

const LOOK_KEY_BASE = 30000000

function pushInsideFrame(
  card: PresetCard,
  base: { width: number; height: number },
  [sw, sh]: [number, number],
  margin = 1.05
): PresetCard {
  const [ax, ay, az] = card.at
  const axisIdx = Math.abs(ax) >= Math.abs(ay) ? 0 : 1
  const limit = ((axisIdx ? base.height : base.width) / 2) * margin
  const coord = card.at[axisIdx]!
  if (Math.abs(coord) < 1e-6) return card
  let factor = 1
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const pt = quatRotate(card.q, [(sx * sw * card.size) / 2, (sy * sh * card.size) / 2, 0])
    const d = FOCAL_LEN - az - pt[2]
    factor = Math.max(factor, ((limit * d) / FOCAL_LEN - Math.sign(coord) * pt[axisIdx]!) / Math.abs(coord))
  }
  return { ...card, at: [ax * factor, ay * factor, az] }
}

function makePresetCard(
  key: number,
  picture: number,
  at: Vec3,
  q: Quat,
  size: number,
  extras: Partial<PresetCard> = {}
): PresetCard {
  return {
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
    ...extras,
  }
}

export function createRingLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = {
    count: 12,
    fill: 0.7,
    wide: 0.94,
    high: 0.9,
    tip: (12 * Math.PI) / 180,
    roll: (8 * Math.PI) / 180,
    duration: 16,
  }
  const R = 1000
  const nPicts = cfg.aspects.length
  const tiltQ = quatMul(quatFromEuler(0, 0, SPEC.roll), quatFromEuler(SPEC.tip, 0, 0))
  const cardW = (SPEC.fill * 2 * Math.PI * R) / SPEC.count
  const shapeOf = (p: number) => aspectShape(cfg.aspects[p]!)
  const maxCardH = cardW / Math.min(1, ...cfg.aspects)
  const bounds: [number, number] = [(SPEC.wide * cfg.base.width) / 2, (SPEC.high * cfg.base.height) / 2]

  const fitsScale = (scale: number) => {
    for (let s = 0; s < 64; s++) {
      const ang = (2 * Math.PI * s) / 64
      const q = quatMul(tiltQ, quatFromEuler(0, ang, 0))
      const p = quatRotate(tiltQ, [R * Math.sin(ang), 0, R * Math.cos(ang)])
      for (const [cx, cy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const corner = quatRotate(q, [(cx * cardW) / 2, (cy * maxCardH) / 2, 0])
        const dist = scale * R - p[2] - corner[2]
        if (dist <= 0) return false
        const sx = (Math.abs(p[0] + corner[0]) * FOCAL_LEN) / dist
        const sy = (Math.abs(p[1] + corner[1]) * FOCAL_LEN) / dist
        if (sx > bounds[0] || sy > bounds[1]) return false
      }
    }
    return true
  }

  let lo = 1.2
  let hi = 12
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (fitsScale(mid)) hi = mid
    else lo = mid
  }
  const dist = hi * R

  const cardAt = (idx: number, t: number): PresetCard => {
    const ang = (2 * Math.PI * (idx + (t / SPEC.duration) * SPEC.count)) / SPEC.count
    const pos = quatRotate(tiltQ, [R * Math.sin(ang), 0, R * Math.cos(ang)])
    const picture = idx % nPicts
    const [sw] = shapeOf(picture)
    return {
      ...makePresetCard(
        LOOK_KEY_BASE + idx,
        picture,
        atCameraZ([pos[0], pos[1], pos[2] - dist]),
        quatMul(tiltQ, quatFromEuler(0, ang, 0)),
        cardW / sw
      ),
      bend: -cardW / R,
      ...({ layer: pos[2] } as Record<string, unknown>),
    }
  }

  return {
    framed: false,
    round: SPEC.duration,
    lives: (t) => Array.from({ length: SPEC.count }, (_, i) => cardAt(i, t)),
    life: (key, t) => {
      const idx = key - LOOK_KEY_BASE
      return idx >= 0 && idx < SPEC.count ? cardAt(idx, t) : null
    },
    comes: (c) => pushInsideFrame(c, cfg.base, shapeOf(c.picture)),
    end: () => atCameraZ([0, 0, -dist - 1.4 * R]),
  }
}

export function createFieldsLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = {
    route: [
      [5, 3],
      [4, 2],
      [3, 1],
      [2, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [4, 4],
    ] as const,
    count: 500,
    box: [400, 600] as const,
    far: 0.08,
    near: 0.63,
    reach: 0.41,
    mix: 0.5,
    pan: 1.45,
    atmosphere: 0.5,
    duration: 16,
    big: 0.3,
  }
  const KEY_OFFSET = LOOK_KEY_BASE + 4000
  const GRID = { width: 1080, cx: 540, cy: 675, cell: 360 }
  const hash01 = (n: number) => {
    const v = Math.sin(n * 12.9898) * 43758.5453
    return v - Math.floor(v)
  }

  const pts = SPEC.route.map(([cx, cy]) => [
    GRID.cx + (cx - 3) * GRID.cell,
    GRID.cy + (cy - 3) * GRID.cell,
  ] as [number, number])
  const unit = cfg.base.width / GRID.width
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const halfH = cfg.base.height / 2 / unit
  const left = GRID.cx + (Math.min(...xs) - GRID.cx) * SPEC.pan - GRID.width / 2 - 200
  const right = GRID.cx + (Math.max(...xs) - GRID.cx) * SPEC.pan + GRID.width / 2 + 200
  const top = GRID.cy + (Math.min(...ys) - GRID.cy) * SPEC.pan - halfH - 200
  const bottom = GRID.cy + (Math.max(...ys) - GRID.cy) * SPEC.pan + halfH + 200
  const cols = Math.max(1, Math.round(Math.sqrt(SPEC.count * ((right - left) / (bottom - top)))))
  const rows = Math.max(1, Math.ceil(SPEC.count / cols))
  const cw = (right - left) / cols
  const ch = (bottom - top) / rows

  const nPicts = cfg.aspects.length
  const picts = gridAssignments(SPEC.count, cols, nPicts, (i) => hash01(i * 2.399 + 1.7))
  const cells = Array.from({ length: SPEC.count }, (_, i) => ({
    x: left + ((i % cols) + 0.5 + (hash01(i * 2 + 1) - 0.5) * 0.85) * cw,
    y: top + (Math.floor(i / cols) + 0.5 + (hash01(i * 2 + 9) - 0.5) * 0.85) * ch,
    picture: picts[i]!,
    mix: hash01(i * 3.137 + 4.2) - 0.5,
  }))

  const routeLen = pts.length
  const wrapPt = (i: number, off: number) => pts[((i + off) % routeLen + routeLen) % routeLen]!
  const spline = (seg: number, t: number): [number, number] => {
    const axis = (k: 0 | 1) => {
      const p0 = wrapPt(seg, -1)[k]
      const p1 = wrapPt(seg, 0)[k]
      const p2 = wrapPt(seg, 1)[k]
      const p3 = wrapPt(seg, 2)[k]
      return (
        0.5 *
        (2 * p1 +
          (-p0 + p2) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
          (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
      )
    }
    return [axis(0), axis(1)]
  }

  const arcTables = Array.from({ length: routeLen }, (_, seg) => {
    const lut = [0]
    for (let s = 1; s <= 64; s++) {
      const p0 = spline(seg, (s - 1) / 64)
      const p1 = spline(seg, s / 64)
      lut.push(lut[s - 1]! + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]))
    }
    const tot = lut[64]!
    return lut.map((v) => v / tot)
  })

  const cameraAt = (t: number): [number, number] => {
    const raw = ((((t / SPEC.duration) % 1) + 1) % 1) * routeLen
    const seg = Math.min(routeLen - 1, Math.floor(raw))
    const lut = arcTables[seg]!
    const u = raw - seg
    let k = 1
    while (k < 64 && lut[k]! < u) k++
    const localU =
      (k - 1 + (u - lut[k - 1]!) / Math.max(1e-12, lut[k]! - lut[k - 1]!)) / 64
    const [sx, sy] = spline(seg, localU)
    return [GRID.cx + (sx - GRID.cx) * SPEC.pan, GRID.cy + (sy - GRID.cy) * SPEC.pan]
  }

  const idQ = quatFromEuler(0, 0, 0)
  const cardAt = (idx: number, [cx, cy]: [number, number]): PresetCard => {
    const cell = cells[idx]!
    const dist = clamp(Math.hypot(cell.x - cx, cell.y - cy) / (SPEC.reach * GRID.width), 0, 1)
    const scale = (SPEC.near + (SPEC.far - SPEC.near) * dist) * (1 + cell.mix * SPEC.mix)
    const hazeU = clamp((dist - 0.5) * 2, 0, 1)
    const aspect = cfg.aspects[cell.picture]!
    let w = SPEC.box[0] * scale * unit
    let h = SPEC.box[1] * scale * unit
    if (aspect > SPEC.box[0] / SPEC.box[1]) h = w / aspect
    else w = h * aspect
    return {
      ...makePresetCard(
        KEY_OFFSET + idx,
        cell.picture,
        atCameraZ([(cell.x - cx) * unit, -(cell.y - cy) * unit, -FOCAL_LEN]),
        idQ,
        Math.max(w, h),
        { haze: SPEC.atmosphere * hazeU * hazeU * (3 - 2 * hazeU) }
      ),
      ...({ layer: scale } as Record<string, unknown>),
    }
  }

  return {
    framed: true,
    step: SPEC.duration / routeLen,
    waits: true,
    keeps: true,
    lives: (t) => {
      const cam = cameraAt(t)
      const [bx, by] = [cfg.base.width * 0.6, cfg.base.height * 0.6]
      return cells
        .map((_, idx) => cardAt(idx, cam))
        .filter((c) => {
          const [sw, sh] = aspectShape(cfg.aspects[c.picture]!).map((v) => (v * c.size) / 2) as [
            number,
            number,
          ]
          return Math.abs(c.at[0]) - sw < bx && Math.abs(c.at[1]) - sh < by
        })
    },
    life: (key, t) => {
      const idx = key - KEY_OFFSET
      return idx >= 0 && idx < SPEC.count ? cardAt(idx, cameraAt(t)) : null
    },
    comes: (c) => pushInsideFrame(c, cfg.base, aspectShape(cfg.aspects[c.picture]!)),
    rises: (c) => (((c as unknown as { layer?: number }).layer ?? 0) < SPEC.big),
    end: () => atCameraZ([0, 0, -3 * FOCAL_LEN]),
  }
}

export function createGridsLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = {
    route: [
      { c: 3, r: 3 },
      { c: 4, r: 1 },
      { c: 2, r: 2 },
      { c: 4, r: 4 },
      { c: 2, r: 5 },
    ],
    fill: 90,
    gap: 3,
    pullBack: 2.2,
    depth: 80,
    seed: 7,
    duration: 12,
  }
  const COL_W = 1000
  const GRID_N = 7
  const KEY_OFFSET = LOOK_KEY_BASE + 10000000
  const mod = (n: number, m: number) => ((n % m) + m) % m

  const hashRng = (seed: number) => {
    let s = seed | 0
    return () => {
      s = (s + 1831565813) | 0
      let t = s
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  const nPicts = cfg.aspects.length
  const cells = Array(49).fill(-1)
  const counts = Array(nPicts).fill(0)
  let seq = 0
  for (const pt of SPEC.route) {
    const idx = pt.r * GRID_N + pt.c
    if (cells[idx]! < 0) {
      cells[idx] = seq++ % nPicts
      counts[cells[idx]!]++
    }
  }
  const cellAt = (c: number, r: number) => cells[mod(r, GRID_N) * GRID_N + mod(c, GRID_N)]!
  let cursor = seq % nPicts
  for (let r = 0; r < GRID_N; r++) {
    for (let c = 0; c < GRID_N; c++) {
      if (cells[r * GRID_N + c]! >= 0) continue
      const adj = [cellAt(c - 1, r), cellAt(c + 1, r), cellAt(c, r - 1), cellAt(c, r + 1)]
      const diag = [
        cellAt(c - 1, r - 1),
        cellAt(c + 1, r - 1),
        cellAt(c - 1, r + 1),
        cellAt(c + 1, r + 1),
      ]
      let best = -1
      let bestScore = Infinity
      for (let i = 0; i < nPicts; i++) {
        const p = (cursor + i) % nPicts
        const score =
          adj.filter((x) => x === p).length * 1000 +
          diag.filter((x) => x === p).length * 100 +
          counts[p]!
        if (score < bestScore) {
          best = p
          bestScore = score
        }
      }
      cells[r * GRID_N + c] = best
      counts[best]!++
      cursor = (best + 1) % nPicts
    }
  }

  const picOf = (c: number, r: number) => cells[mod(r, GRID_N) * GRID_N + mod(c, GRID_N)]!
  const gapPx = (SPEC.gap / 100) * COL_W
  const hAt = (c: number, r: number) => COL_W / cfg.aspects[picOf(c, r)]!
  const columns = Array.from({ length: GRID_N }, (_, col) => {
    const middles: number[] = []
    let y = -hAt(col, 0) / 2
    for (let r = 0; r < GRID_N; r++) {
      const h = hAt(col, r)
      middles.push(y + h / 2)
      y += h + gapPx
    }
    return { middles, total: y + hAt(col, 0) / 2 }
  })

  const rng = hashRng(SPEC.seed)
  const avgH = columns.reduce((s, c) => s + c.total, 0) / GRID_N / GRID_N
  const colShift = columns.map(() => (rng() - 0.5) * avgH)
  const colStep = COL_W + gapPx
  const tileXY = (c: number, r: number): [number, number] => {
    const col = columns[mod(c, GRID_N)]!
    const y = col.middles[mod(r, GRID_N)]! + Math.floor(r / GRID_N) * col.total
    return [c * colStep, colShift[mod(c, GRID_N)]! - y]
  }

  const zVals = Array.from({ length: 49 }, (_, i) => -1 + (2 * i) / 48)
  const shuffleRng = hashRng(SPEC.seed)
  for (let i = zVals.length - 1; i > 0; i--) {
    const j = Math.floor(shuffleRng() * (i + 1))
    ;[zVals[i], zVals[j]] = [zVals[j]!, zVals[i]!]
  }
  const layerIdx = zVals.map((v) => zVals.filter((other) => other < v).length)

  const focusDist = (pt: { c: number; r: number }) =>
    (FOCAL_LEN / (SPEC.fill / 100)) * Math.max(COL_W / cfg.base.width, hAt(pt.c, pt.r) / cfg.base.height)

  const cameraAt = (t: number) => {
    const n = SPEC.route.length
    const s = mod(t / SPEC.duration, 1) * n
    const seg = Math.min(n - 1, Math.floor(s))
    const u = clamp(s - seg, 0, 1)
    const a = SPEC.route[seg]!
    const b = SPEC.route[(seg + 1) % n]!
    const [ax, ay] = tileXY(a.c, a.r)
    const [bx, by] = tileXY(b.c, b.r)
    const d0 = focusDist(a)
    const wave = Math.sin(Math.PI * u)
    return {
      x: ax + (bx - ax) * u,
      y: ay + (by - ay) * u,
      distance: d0 * (focusDist(b) / d0) ** u * (1 + (SPEC.pullBack - 1) * wave),
      wave,
    }
  }

  const idQ = quatFromEuler(0, 0, 0)
  const tileAt = (c: number, r: number, cam: ReturnType<typeof cameraAt>): PresetCard => {
    const idx = mod(r, GRID_N) * GRID_N + mod(c, GRID_N)
    const [x, y] = tileXY(c, r)
    const zOff = (SPEC.depth / 100) * 0.5 * cam.distance * zVals[idx]! * cam.wave
    const picture = picOf(c, r)
    return {
      ...makePresetCard(
        KEY_OFFSET + (c + 1000) * 2000 + (r + 1000),
        picture,
        atCameraZ([x - cam.x, y - cam.y, zOff - cam.distance]),
        idQ,
        COL_W / aspectShape(cfg.aspects[picture]!)[0]
      ),
      ...({ layer: layerIdx[idx] } as Record<string, unknown>),
    }
  }

  return {
    framed: true,
    step: SPEC.duration / SPEC.route.length,
    waits: true,
    lives: (t) => {
      const cam = cameraAt(t)
      const reachDist = cam.distance + (SPEC.depth / 100) * 0.5 * cam.distance * cam.wave
      const [bw, bh] = [cfg.base.width, cfg.base.height]
      const maxH = Math.max(...Array.from({ length: 49 }, (_, i) => hAt(i % GRID_N, Math.floor(i / GRID_N))))
      const spanX = (bw * reachDist) / FOCAL_LEN + COL_W
      const spanY = (bh * reachDist) / FOCAL_LEN + maxH
      const out: PresetCard[] = []
      for (let c = Math.floor((cam.x - spanX) / colStep); c <= Math.ceil((cam.x + spanX) / colStep); c++) {
        const y0 = tileXY(c, 0)[1]
        const stepY = columns[mod(c, GRID_N)]!.total / GRID_N
        const rMin = Math.floor((y0 - (cam.y + spanY)) / stepY) - 2
        const rMax = Math.ceil((y0 - (cam.y - spanY)) / stepY) + 2
        for (let r = rMin; r <= rMax; r++) {
          const tile = tileAt(c, r, cam)
          const proj = FOCAL_LEN / (FOCAL_LEN - tile.at[2])
          const [hw, hh] = aspectShape(cfg.aspects[tile.picture]!).map((v) => (v * tile.size * proj) / 2) as [
            number,
            number,
          ]
          if (Math.abs(tile.at[0] * proj) - hw < bw && Math.abs(tile.at[1] * proj) - hh < bh) {
            out.push(tile)
          }
        }
      }
      return out
    },
    life: (key, t) => {
      const id = key - KEY_OFFSET
      return id < 0 || id >= 4000000 ? null : tileAt(Math.floor(id / 2000) - 1000, mod(id, 2000) - 1000, cameraAt(t))
    },
    comes: (c) => pushInsideFrame(c, cfg.base, aspectShape(cfg.aspects[c.picture]!)),
    end: () => atCameraZ([0, 0, -3 * focusDist(SPEC.route[0]!)]),
  }
}

export function createRingsLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = {
    rings: 2,
    count: 24,
    inner: 241.92,
    gap: 278.208,
    width: 172.8,
    wobble: 3,
    duration: 18,
    wide: 0.94,
    high: 0.9,
    fan: 1.5,
  }
  const KEY_OFFSET = LOOK_KEY_BASE + 1000
  const DEG = Math.PI / 180
  const radii = Array.from({ length: SPEC.rings }, (_, i) => Math.max(1, SPEC.inner + i * SPEC.gap))
  const totalR = radii.reduce((a, b) => a + b, 0)
  let running = 0
  const ringDefs = radii.map((radius, idx) => {
    const cards = Math.max(3, Math.round((SPEC.count * radius) / totalR))
    const r = {
      radius,
      cards,
      first: running,
      spin: idx % 2 === 1 ? -1 : 1,
      tip: quatFromEuler(
        idx % 2 === 0 ? SPEC.wobble * (idx / 2 + 1) * DEG : 0,
        idx % 2 === 1 ? -SPEC.wobble * ((idx + 1) / 2) * DEG : 0,
        0
      ),
    }
    running += cards
    return r
  })

  const nPicts = cfg.aspects.length
  const shapeOf = (p: number) => aspectShape(cfg.aspects[p]!)
  const ringPos = (rIdx: number, cIdx: number, t: number) => {
    const r = ringDefs[rIdx]!
    const ang = 2 * Math.PI * (cIdx / r.cards + (r.spin * t) / SPEC.duration)
    return {
      at: quatRotate(r.tip, [Math.sin(ang) * r.radius, Math.cos(ang) * r.radius, SPEC.fan * cIdx]),
      q: quatMul(r.tip, quatFromEuler(0, 0, -ang)),
    }
  }

  const bounds: [number, number] = [(SPEC.wide * cfg.base.width) / 2, (SPEC.high * cfg.base.height) / 2]
  const fits = (d: number) =>
    ringDefs.every((r, rIdx) =>
      Array.from({ length: 64 }, (_, s) => s).every((s) => {
        const pic = (r.first + (s % r.cards)) % nPicts
        const [sw, sh] = shapeOf(pic)
        const sz = SPEC.width / sw
        const { at, q } = ringPos(rIdx, s % r.cards, (s / 64) * SPEC.duration)
        return (
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ] as const
        ).every(([cx, cy]) => {
          const corner = quatRotate(q, [(cx * sw * sz) / 2, (cy * sh * sz) / 2, 0])
          const dist = d - at[2] - corner[2]
          return (
            dist > 0 &&
            (Math.abs(at[0] + corner[0]) * FOCAL_LEN) / dist <= bounds[0] &&
            (Math.abs(at[1] + corner[1]) * FOCAL_LEN) / dist <= bounds[1]
          )
        })
      })
    )

  let lo = 300
  let hi = 20000
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (fits(mid)) hi = mid
    else lo = mid
  }
  const dist = Math.max(hi, 1000)

  const cardAt = (rIdx: number, cIdx: number, t: number): PresetCard => {
    const r = ringDefs[rIdx]!
    const picture = (r.first + cIdx) % nPicts
    const { at, q } = ringPos(rIdx, cIdx, t)
    return {
      ...makePresetCard(
        KEY_OFFSET + r.first + cIdx,
        picture,
        atCameraZ([at[0], at[1], at[2] - dist]),
        q,
        SPEC.width / shapeOf(picture)[0]
      ),
      ...({ layer: r.first + cIdx } as Record<string, unknown>),
    }
  }

  return {
    framed: false,
    lives: (t) =>
      ringDefs.flatMap((r, rIdx) => Array.from({ length: r.cards }, (_, cIdx) => cardAt(rIdx, cIdx, t))),
    life: (key, t) => {
      const id = key - KEY_OFFSET
      const rIdx = ringDefs.findIndex((r) => id >= r.first && id < r.first + r.cards)
      return rIdx < 0 ? null : cardAt(rIdx, id - ringDefs[rIdx]!.first, t)
    },
    comes: (c) => pushInsideFrame(c, cfg.base, shapeOf(c.picture)),
    end: () => atCameraZ([0, 0, -dist - 2 * (SPEC.inner + SPEC.gap * (SPEC.rings - 1))]),
  }
}

export function createRollLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = {
    width: 900,
    gap: 28,
    flat: 0.56,
    radius: 320,
    shade: 0.45,
    distance: 1000,
    duration: 16,
  }
  const KEY_OFFSET = LOOK_KEY_BASE + 3000
  const mod = (n: number, m: number) => ((n % m) + m) % m
  const nPicts = cfg.aspects.length
  const halfH = cfg.base.height / 2
  const flat = SPEC.flat * halfH
  const reachY = flat + (Math.PI / 2) * SPEC.radius
  const heights = cfg.aspects.map((a) => SPEC.width / a)
  const avgH = heights.reduce((a, b) => a + b, 0) / nPicts
  const pitchAvg = avgH + SPEC.gap
  const jitterSum = heights.reduce((s, h) => s + Math.abs(h - avgH), 0)
  const span = Math.max(flat + Math.PI * SPEC.radius, halfH * 1.3) + jitterSum
  const slotCount = nPicts * Math.max(1, Math.ceil((2 * span + 2 * pitchAvg) / (nPicts * pitchAvg)))

  const centers: number[] = []
  let y = -heights[0]! / 2
  for (let i = 0; i < slotCount; i++) {
    const h = heights[i % nPicts]!
    centers.push(y + h / 2)
    y += h + SPEC.gap
  }
  const periodLen = y + heights[0]! / 2
  const posAtInt = (i: number) => centers[mod(i, slotCount)]! + Math.floor(i / slotCount) * periodLen
  const posAt = (f: number) => {
    const i = Math.floor(f)
    return posAtInt(i) + (f - i) * (posAtInt(i + 1) - posAtInt(i))
  }
  const middleFor = (idx: number, phase: number) => {
    const diff = posAt(idx) - posAt(-phase)
    const wrapped = mod(idx + phase + slotCount / 2, slotCount) - slotCount / 2
    return diff - Math.round((idx + phase - wrapped) / slotCount) * periodLen
  }

  const drumAt = (mid: number) => {
    const [py, pz, ang] = drumProfile(mid, flat, SPEC.radius)
    return {
      at: atCameraZ([0, py, pz - SPEC.distance]),
      q: quatFromEuler(-ang, 0, 0),
      drum: { middle: mid, flat, radius: SPEC.radius, weight: 1, shade: SPEC.shade },
      layer: pz,
    }
  }

  const cardAt = (idx: number, t: number): PresetCard => {
    const picture = idx % nPicts
    const d = drumAt(middleFor(idx, (t / SPEC.duration) * nPicts))
    return {
      ...makePresetCard(
        KEY_OFFSET + idx,
        picture,
        d.at,
        d.q,
        SPEC.width / aspectShape(cfg.aspects[picture]!)[0],
        { drum: d.drum }
      ),
      ...({ layer: d.layer } as Record<string, unknown>),
    }
  }

  const inView = (c: PresetCard) =>
    Math.abs(c.drum!.middle) - heights[c.picture]! / 2 < reachY + pitchAvg / 2

  return {
    framed: false,
    step: SPEC.duration / nPicts,
    waits: true,
    lives: (t) => Array.from({ length: slotCount }, (_, i) => cardAt(i, t)).filter(inView),
    life: (key, t) => {
      const idx = key - KEY_OFFSET
      return idx >= 0 && idx < slotCount ? cardAt(idx, t) : null
    },
    comes: (c) => {
      const idx = c.key - KEY_OFFSET
      const mid = Math.sign(c.drum!.middle) * (reachY + heights[c.picture]! / 2 + SPEC.gap)
      const d = drumAt(mid)
      return {
        ...cardAt(idx, 0),
        ...d,
        key: c.key,
        picture: c.picture,
      }
    },
    end: () => atCameraZ([0, 0, -3 * SPEC.distance]),
  }
}

export function createScaleLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = { duration: 4, count: 10, layers: 5, size: 1 }
  const KEY_OFFSET = LOOK_KEY_BASE + 5000
  const mod = (n: number, m: number) => ((n % m) + m) % m
  const easeOut5 = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 5
  const nPicts = cfg.aspects.length
  const step = SPEC.duration / SPEC.count
  const span = SPEC.layers * step
  const shape = aspectShape(cfg.aspects.reduce((a, b) => a + b, 0) / nPicts)
  const size = SPEC.size * Math.min(cfg.base.width / shape[0], cfg.base.height / shape[1])
  const idQ = quatFromEuler(0, 0, 0)
  const picts = spacedIndices(SPEC.count, nPicts)

  const cardAt = (idx: number, t: number): PresetCard | null => {
    if (t < (idx - 1) * step) return null
    const scale = easeOut5((t - idx * step) / span)
    return {
      ...makePresetCard(KEY_OFFSET + idx, picts[mod(idx, SPEC.count)]!, atCameraZ([0, 0, -FOCAL_LEN]), idQ, size * scale, {
        shape,
      }),
      ...({ layer: idx } as Record<string, unknown>),
    }
  }

  return {
    framed: false,
    lives: (t) => {
      const top = Math.floor(t / step) + 1
      return Array.from({ length: Math.ceil(span / step) + 3 }, (_, r) => cardAt(top - r, t))
        .filter((x): x is PresetCard => x !== null)
        .reverse()
    },
    life: (key, t) => cardAt(key - KEY_OFFSET, t),
    comes: (c) => c,
    step: 2 * step,
    waits: true,
    end: () => atCameraZ([0, 0, -3 * FOCAL_LEN]),
  }
}

export function createTrailLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = {
    count: 18,
    duration: 10,
    life: 0.5,
    wide: 246.24,
    from: 0.5,
    box: [0.72, 0.52] as const,
    birth: 0.16,
    melt: 0.32,
  }
  const KEY_OFFSET = LOOK_KEY_BASE + 7000
  const mod = (n: number, m: number) => ((n % m) + m) % m
  const WAYPOINTS: ReadonlyArray<[number, number]> = [
    [1, 0],
    [0.705, -0.705],
    [0, -1],
    [-0.705, -0.705],
    [-1, 0],
    [-0.705, 0.705],
    [0, 1],
    [0.705, 0.705],
  ]

  const posOnLoop = (u: number): [number, number] => {
    const n = WAYPOINTS.length
    const s = mod(u, 1) * n
    const seg = Math.min(n - 1, Math.floor(s))
    const t = s - seg
    const pt = (k: number) => WAYPOINTS[mod(seg + k, n)]!
    const catmull = (p0: number, p1: number, p2: number, p3: number) =>
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
    return [
      catmull(pt(-1)[0], pt(0)[0], pt(1)[0], pt(2)[0]),
      catmull(pt(-1)[1], pt(0)[1], pt(1)[1], pt(2)[1]),
    ]
  }

  const envelope = (u: number) => {
    if (u < SPEC.birth) {
      const k = u / SPEC.birth
      const s = 1 - (1 - k) ** 3 * (1 - 2.2 * k)
      return { scale: SPEC.from + (1 - SPEC.from) * s, shows: clamp(k * 3, 0, 1) }
    }
    if (u > 1 - SPEC.melt) {
      const k = (u - (1 - SPEC.melt)) / SPEC.melt
      return { scale: 1 - 0.12 * k * k, shows: 1 - k * k }
    }
    return { scale: 1, shows: 1 }
  }

  const nPicts = cfg.aspects.length
  const step = SPEC.duration / SPEC.count
  const rx = (SPEC.box[0] * cfg.base.width) / 2
  const ry = (SPEC.box[1] * cfg.base.height) / 2
  const idQ: Quat = [0, 0, 0, 1]

  const cardAt = (idx: number, t: number): PresetCard | null => {
    const u = (t - idx * step) / (SPEC.life * SPEC.duration)
    if (u < 0 || u >= 1) return null
    const slot = mod(idx, SPEC.count)
    const pic = slot % nPicts
    const aspect = cfg.aspects[pic]!
    const [lx, ly] = posOnLoop(slot / SPEC.count)
    const { scale, shows } = envelope(u)
    return {
      ...makePresetCard(
        KEY_OFFSET + idx,
        pic,
        atCameraZ([lx * rx, -ly * ry, -FOCAL_LEN]),
        idQ,
        SPEC.wide * Math.max(1, 1 / aspect) * scale,
        { shows, shape: aspectShape(aspect) }
      ),
      ...({ layer: idx } as Record<string, unknown>),
    }
  }

  return {
    framed: false,
    lives: (t) => {
      const top = Math.floor(t / step)
      return Array.from({ length: Math.ceil(SPEC.count * SPEC.life) + 1 }, (_, r) => cardAt(top - r, t))
        .filter((x): x is PresetCard => x !== null)
        .reverse()
    },
    life: (key, t) => cardAt(key - KEY_OFFSET, t),
    comes: (c) => ({ ...c, shows: 0 }),
    rises: (c) => (c.shows ?? 1) < 1,
    end: () => atCameraZ([0, 0, -3 * FOCAL_LEN]),
    laid: (key) => mod(key - KEY_OFFSET, SPEC.count) % nPicts,
    waits: true,
    start: 37 * step + 0.1 * SPEC.life * SPEC.duration,
    pace: 10.5,
  }
}

export function createTunnelLook(cfg: { aspects: number[]; base: { width: number; height: number } }): LookPreset {
  const SPEC = {
    count: 6,
    rings: 14,
    width: 1080,
    height: 1440,
    cell: 900,
    scale: 0.97,
    fade: 0.45,
    duration: 10,
  }
  const SIDES = 4
  const SIDE_QS: Quat[] = [
    quatFromEuler(0, Math.PI / 2, 0),
    quatFromEuler(0, -Math.PI / 2, 0),
    quatFromEuler(-Math.PI / 2, 0, 0),
    quatFromEuler(Math.PI / 2, 0, 0),
  ]
  const ringCount = SPEC.count * Math.max(1, Math.ceil(SPEC.rings / SPEC.count))
  const ringIdxMax = ringCount - 1
  const visibility = (depthIdx: number) => {
    const denom = Math.max(1, ringIdxMax)
    return (1 - SPEC.fade * smoothstep(0, 1, depthIdx / denom)) * Math.min(1, Math.max(0, denom - depthIdx))
  }
  const travel = (t: number) => (t / SPEC.duration) * SPEC.count
  const mod = (n: number, m: number) => ((n % m) + m) % m
  const ringCoordFromZ = (z: number) => (FOCAL_LEN - z - 1) / SPEC.cell - 0.5
  const nPicts = cfg.aspects.length
  const sideDims = fitBoxShape(SPEC.cell * SPEC.scale, SPEC.height * SPEC.scale)
  const capDims = fitBoxShape(SPEC.width * SPEC.scale, SPEC.cell * SPEC.scale)
  const dims = [sideDims, sideDims, capDims, capDims]
  const keyOf = (r: number, s: number) => LOOK_KEY_BASE + (r + 100000) * SIDES + s

  const cardAt = (r: number, s: number, depthIdx: number): PresetCard => {
    const z = -(depthIdx + 0.5) * SPEC.cell - 1
    const centers: Vec3[] = [
      [-SPEC.width / 2, 0, z],
      [SPEC.width / 2, 0, z],
      [0, -SPEC.height / 2, z],
      [0, SPEC.height / 2, z],
    ]
    const pic = (mod(r, SPEC.count) * SIDES + s) % nPicts
    return makePresetCard(keyOf(r, s), pic, atCameraZ(centers[s]!), SIDE_QS[s]!, dims[s]!.size, {
      shape: dims[s]!.shape,
      haze: 1 - visibility(depthIdx),
    })
  }

  return {
    framed: true,
    lives: (t) => {
      const c = travel(t)
      const out: PresetCard[] = []
      for (let r = Math.ceil(c - 0.5); r - c < ringIdxMax + 1; r++) {
        for (let s = 0; s < SIDES; s++) out.push(cardAt(r, s, r - c))
      }
      return out
    },
    life: (key, t) => {
      const d = key - LOOK_KEY_BASE
      const s = mod(d, SIDES)
      const r = (d - s) / SIDES - 100000
      return cardAt(r, s, r - travel(t))
    },
    comes: (c) => pushInsideFrame(c, cfg.base, c.shape ?? [1, 1]),
    end: () => atCameraZ([0, 0, -(ringIdxMax + 1) * SPEC.cell - 1]),
    takes: (c) => ringCoordFromZ(c.at[2]) >= 1.5,
    rises: (c) => ringCoordFromZ(c.at[2]) >= 6,
    hazeAt: (pos) => 1 - visibility(ringCoordFromZ(pos[2])),
  }
}

export const CATEGORY_PRESET_NAMES = [
  'ring',
  'rings',
  'grids',
  'roll',
  'fields',
  'scale',
  'trail',
] as const

export const PRESET_BUILDERS = {
  ring: createRingLook,
  rings: createRingsLook,
  grids: createGridsLook,
  roll: createRollLook,
  fields: createFieldsLook,
  scale: createScaleLook,
  trail: createTrailLook,
  tunnel: createTunnelLook,
}

// --- Wall Grid Geometry (for Hero Passage & Categories Wall) ---

export const WALL_KEY_BASE = 20000000

const wallLensTargetZ = () => FOCAL_LEN - wallLensDist()
const wallScreenOrigin: Vec3 = [0, 0, FOCAL_LEN]

function intersectRayPlane(q: Quat, pos: Vec3, sx: number, sy: number): [number, number] {
  const f = wallLensDist()
  const ray: Vec3 = [sx / f, -sy / f, -1]
  const normal = quatRotate(q, [0, 0, 1])
  const denom = normal[0] * ray[0] + normal[1] * ray[1] + normal[2] * ray[2]
  const t =
    (normal[0] * (pos[0] - wallScreenOrigin[0]) +
      normal[1] * (pos[1] - wallScreenOrigin[1]) +
      normal[2] * (pos[2] - wallScreenOrigin[2])) /
    denom
  const worldHit: Vec3 = [
    wallScreenOrigin[0] + t * ray[0] - pos[0],
    wallScreenOrigin[1] + t * ray[1] - pos[1],
    wallScreenOrigin[2] + t * ray[2] - pos[2],
  ]
  const invQ: Quat = [-q[0], -q[1], -q[2], q[3]]
  const local = quatRotate(invQ, worldHit)
  return [local[0], local[1]]
}

function scanlineXRange(poly: Array<[number, number]>, y: number): [number, number] | null {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]!
    const [x2, y2] = poly[(i + 1) % poly.length]!
    if ((y1 - y) * (y2 - y) > 0 || y1 === y2) continue
    const x = x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)
    lo = Math.min(lo, x)
    hi = Math.max(hi, x)
  }
  return lo <= hi ? [lo, hi] : null
}

function pickRowPicts(pool: number[], count: number, seed: number): number[] {
  const rng = createRng(seed)
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    const avoid = new Set([out[i - 1], i === count - 1 ? out[0] : undefined])
    const opts = pool.filter((v) => !avoid.has(v))
    const list = opts.length ? opts : pool
    out.push(list[Math.floor(rng() * list.length)]!)
  }
  return out
}

export interface WallSlot {
  row: number
  k: number
  picture: number
  over?: boolean
}

export interface WallLayout {
  width: number
  height: number
  size: number
  pitch: number
  rise: number
  turn: Quat
  middle: Vec3
  rows: Array<{ r: number; middle: number; length: number; count: number; way: number }>
  slots: WallSlot[]
}

export function buildWallGrid(width: number, height: number, nPicts: number): WallLayout {
  const size = WALL_CONF.size * Math.sqrt(width * height)
  const pitch = size * WALL_CONF.shape * (1 + WALL_CONF.gap)
  const rise = size + size * WALL_CONF.shape * WALL_CONF.gap
  const turn = quatMul(
    quatFromEuler(0, 0, WALL_CONF.roll),
    quatMul(quatFromEuler(-WALL_CONF.tilt, 0, 0), quatFromEuler(0, 0, WALL_CONF.twist))
  )
  const middle: Vec3 = [0, 0, wallLensTargetZ()]
  const poly = (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([sx, sy]) => intersectRayPlane(turn, middle, (sx * width) / 2, (sy * height) / 2))
  const ys = poly.map((p) => p[1])
  const rows: WallLayout['rows'] = []
  const slots: WallSlot[] = []
  const parityGroups =
    nPicts >= 6
      ? [0, 1].map((p) => Array.from({ length: nPicts }, (_, i) => i).filter((v) => v % 2 === p))
      : [Array.from({ length: nPicts }, (_, i) => i)]

  for (let r = Math.ceil((Math.min(...ys) - size / 2) / rise); r * rise < Math.max(...ys) + size / 2; r++) {
    const ry = r * rise
    let minX = Infinity
    let maxX = -Infinity
    for (const scanY of [ry - size / 2, ry, ry + size / 2]) {
      const span = scanlineXRange(poly, scanY)
      if (span) {
        minX = Math.min(minX, span[0])
        maxX = Math.max(maxX, span[1])
      }
    }
    for (const [vx, vy] of poly) {
      if (Math.abs(vy - ry) <= size / 2) {
        minX = Math.min(minX, vx)
        maxX = Math.max(maxX, vx)
      }
    }
    if (minX > maxX) continue
    const count = Math.ceil((maxX - minX + 2 * pitch) / pitch)
    const rowIdx = rows.length
    const par = ((r % 2) + 2) % 2
    rows.push({
      r,
      middle: (minX + maxX) / 2,
      length: count * pitch,
      count,
      way: par ? -1 : 1,
    })
    const pool = parityGroups[parityGroups.length > 1 ? par : 0]!
    for (const [k, picture] of pickRowPicts(pool, count, Math.imul(r + 101, 2654435761)).entries()) {
      slots.push({ row: rowIdx, k, picture })
    }
  }

  return { width, height, size, pitch, rise, turn, middle, rows, slots }
}

export function slideWallRows(wall: WallLayout, offsets: number[], progress: number) {
  for (const [i, row] of wall.rows.entries()) {
    offsets[i] = row.way * WALL_CONF.slide * progress
  }
}

export function slotLocalX(wall: WallLayout, slot: WallSlot, offsets: number[]): number {
  const row = wall.rows[slot.row]!
  const raw = slot.k * wall.pitch + (offsets[slot.row] ?? 0)
  const len = row.length
  return row.middle + ((((raw + len / 2) % len) + len) % len) - len / 2
}

export function slotPose3D(wall: WallLayout, slot: WallSlot, offsets: number[]) {
  const lx = slotLocalX(wall, slot, offsets)
  const ly = wall.rows[slot.row]!.r * wall.rise
  const world = quatRotate(wall.turn, [lx, ly, 0])
  return {
    at: [wall.middle[0] + world[0], wall.middle[1] + world[1], wall.middle[2] + world[2]] as Vec3,
    q: wall.turn,
  }
}

export function projectWallPoint([x, y, z]: Vec3): [number, number] {
  const f = wallLensDist()
  const dz = wallScreenOrigin[2] - z
  return [(f * x) / dz, (-f * y) / dz]
}

export function wallSlotSeenPoly(
  wall: WallLayout,
  slot: WallSlot,
  offsets: number[],
  shape = WALL_CONF.shape
): Array<[number, number]> {
  const { at, q } = slotPose3D(wall, slot, offsets)
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([sx, sy]) => {
    const off = quatRotate(q, [(sx * shape * wall.size) / 2, (sy * wall.size) / 2, 0])
    return projectWallPoint([at[0] + off[0], at[1] + off[1], at[2] + off[2]])
  })
}

export function wallSlotVisible(wall: WallLayout, slot: WallSlot, offsets: number[]): boolean {
  const hw = wall.width / 2
  const hh = wall.height / 2
  return convexIntersects(wallSlotSeenPoly(wall, slot, offsets), [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ])
}

export function materializeBuffer<T>(store: unknown[], index: number, decode: (buf: Float64Array) => T): T {
  const item = store[index]
  if (!(item instanceof Float64Array)) return item as T
  const decoded = decode(item)
  store[index] = decoded
  return decoded
}

export { decodeAirMap }
export type { AirState }
