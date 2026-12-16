import type { Vec3 } from './math'

export interface DepthGoal {
  corners: Vec3[]
  seen: Array<[number, number]>
  depth: number
  layer?: number
}

export interface DepthItem {
  key: number
  corners: Vec3[]
  seen: Array<[number, number]>
  depth: number
  layer?: number
  sets?: number
  under?: number
  rises?: boolean
  sinks?: boolean
  haze?: number
  goal?: DepthGoal
}

export interface DepthGraph {
  ranks: Map<number, number>
  shares: Map<string, number>
  met?: Map<string, number>
}

export const EMPTY_GRAPH: DepthGraph = {
  ranks: new Map(),
  shares: new Map(),
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

export function bbox2D(pts: Array<[number, number]>): [number, number, number, number] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!
    if (p[0] < minX) minX = p[0]
    if (p[0] > maxX) maxX = p[0]
    if (p[1] < minY) minY = p[1]
    if (p[1] > maxY) maxY = p[1]
  }
  return [minX, minY, maxX, maxY]
}

const disjointBoxes = (a: [number, number, number, number], b: [number, number, number, number]) =>
  a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]

function satAxisCheck(
  poly: Array<[number, number]>,
  aPts: Array<[number, number]>,
  bPts: Array<[number, number]>
) {
  for (let i = 0; i < poly.length; i++) {
    const p0 = poly[i]!
    const p1 = poly[(i + 1) % poly.length]!
    const nx = p0[1] - p1[1]
    const ny = p1[0] - p0[0]
    let minA = Infinity
    let maxA = -Infinity
    let minB = Infinity
    let maxB = -Infinity
    for (let k = 0; k < aPts.length; k++) {
      const v = aPts[k]![0] * nx + aPts[k]![1] * ny
      if (v < minA) minA = v
      if (v > maxA) maxA = v
    }
    for (let k = 0; k < bPts.length; k++) {
      const v = bPts[k]![0] * nx + bPts[k]![1] * ny
      if (v < minB) minB = v
      if (v > maxB) maxB = v
    }
    if (maxA <= minB || maxB <= minA) return false
  }
  return true
}

export const polygonsOverlap = (a: Array<[number, number]>, b: Array<[number, number]>) =>
  satAxisCheck(a, a, b) && satAxisCheck(b, a, b)

export function convexIntersects(a: Array<[number, number]>, b: Array<[number, number]>) {
  return !disjointBoxes(bbox2D(a), bbox2D(b)) && polygonsOverlap(a, b)
}

function planeSides(planeItem: { corners: Vec3[] }, eye: Vec3, pts: Vec3[]): number[] {
  const [c0, c1, , c3] = planeItem.corners as [Vec3, Vec3, Vec3, Vec3]
  const n = cross3(sub3(c1, c0), sub3(c3, c0))
  const nLen = Math.hypot(...n) || 1
  const eyeSign = Math.sign(dot3(n, sub3(eye, c0)))
  return pts.map((p) => {
    const d = dot3(n, sub3(p, c0)) / nLen
    return Math.abs(d) < 0.5 ? 0 : Math.sign(d) * eyeSign
  })
}

function planeCompare(a: { corners: Vec3[] }, b: { corners: Vec3[] }, eye: Vec3): number {
  const sa = planeSides(b, eye, a.corners)
  const sb = planeSides(a, eye, b.corners)
  const aFront = sa.every((v) => v >= 0) || sb.every((v) => v <= 0)
  const bFront = sb.every((v) => v >= 0) || sa.every((v) => v <= 0)
  return aFront === bFront ? 0 : aFront ? 1 : -1
}

export function polygonArea(poly: Array<[number, number]>): number {
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]!
    const [x2, y2] = poly[(i + 1) % poly.length]!
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

export function clipPolygon(
  subject: Array<[number, number]>,
  clip: Array<[number, number]>
): Array<[number, number]> {
  const orient = polygonArea(clip) > 0 ? 1 : -1
  let out = subject
  for (let i = 0; i < clip.length && out.length; i++) {
    const [x1, y1] = clip[i]!
    const [x2, y2] = clip[(i + 1) % clip.length]!
    const inside = (p: [number, number]) => orient * ((x2 - x1) * (p[1] - y1) - (y2 - y1) * (p[0] - x1))
    const next: Array<[number, number]> = []
    for (let k = 0; k < out.length; k++) {
      const a = out[k]!
      const b = out[(k + 1) % out.length]!
      const ia = inside(a)
      const ib = inside(b)
      if (ia >= 0) next.push(a)
      if (ia * ib < 0) {
        const t = ia / (ia - ib)
        next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
    }
    out = next
  }
  return out
}

function rayDepth(item: { corners: Vec3[] }, eye: Vec3, [sx, sy]: [number, number]): number {
  const [c0, c1, , c3] = item.corners as [Vec3, Vec3, Vec3, Vec3]
  const n = cross3(sub3(c1, c0), sub3(c3, c0))
  return dot3(n, sub3(c0, eye)) / dot3(n, [sx / eye[2], -sy / eye[2], -1])
}

export function compareRayDepth(
  a: { corners: Vec3[]; seen: Array<[number, number]> },
  b: { corners: Vec3[]; seen: Array<[number, number]> },
  eye: Vec3
): number {
  const inter = clipPolygon(a.seen, b.seen)
  if (inter.length < 3) return 0
  const cx = inter.reduce((s, p) => s + p[0], 0) / inter.length
  const cy = inter.reduce((s, p) => s + p[1], 0) / inter.length
  const samples = [
    [cx, cy] as [number, number],
    ...inter.map(([px, py]) => [cx + (px - cx) * 0.8, cy + (py - cy) * 0.8] as [number, number]),
  ]
  const signs = samples.map((pt) => {
    const diff = rayDepth(b, eye, pt) - rayDepth(a, eye, pt)
    return Math.abs(diff) < 1e-6 * eye[2] ? 0 : Math.sign(diff)
  })
  return signs.every((s) => s > 0) ? 1 : signs.every((s) => s < 0) ? -1 : 0
}

function areCoplanar(a: { corners: Vec3[] }, b: { corners: Vec3[] }, eye: Vec3): boolean {
  const [c0, c1, , c3] = a.corners as [Vec3, Vec3, Vec3, Vec3]
  const n = cross3(sub3(c1, c0), sub3(c3, c0))
  const nLen = Math.sqrt(dot3(n, n))
  return b.corners.every((pt) => Math.abs(dot3(n, sub3(pt, c0))) < 1e-6 * eye[2] * nLen)
}

function goalLayerTiebreak(a: DepthItem, b: DepthItem): number {
  const ga = a.goal
  const gb = b.goal
  if (!ga || !gb || ga.layer === undefined || gb.layer === undefined) return 0
  const avg = (pts: Array<[number, number]>) => [
    pts.reduce((s, p) => s + p[0], 0) / pts.length,
    pts.reduce((s, p) => s + p[1], 0) / pts.length,
  ]
  const [ca, cb] = [avg(ga.seen), avg(gb.seen)]
  return Math.hypot(ca[0]! - cb[0]!, ca[1]! - cb[1]!) < 0.001
    ? Math.sign(ga.layer - gb.layer)
    : 0
}

const SHARE_THRESHOLD = 0.02

export function remapGraphKeys(graph: DepthGraph, aliasMap: Map<number, number>): DepthGraph {
  if (!aliasMap.size) return graph
  const mapKey = (k: number) => aliasMap.get(k) ?? k
  const mapPair = (pair: string) => {
    const [a, b] = pair.split(':').map((s) => mapKey(Number(s)))
    return a! < b! ? `${a}:${b}` : `${b}:${a}`
  }
  return {
    ranks: new Map([...graph.ranks].map(([k, v]) => [mapKey(k), v])),
    shares: new Map([...graph.shares].map(([k, v]) => [mapPair(k), v])),
    met: graph.met && new Map([...graph.met].map(([k, v]) => [mapPair(k), mapKey(v)])),
  }
}

const byLayer = (a: { layer?: number }, b: { layer?: number }) =>
  a.layer === undefined || b.layer === undefined ? 0 : Math.sign(a.layer - b.layer)

const byRiseSink = (a: DepthItem, b: DepthItem) => {
  if (!!a.rises !== !!b.rises) {
    const [rising, other] = a.rises ? [a, b] : [b, a]
    const sign = other.sinks ? Math.sign((other.haze ?? 0) - (rising.haze ?? 0)) : -1
    return a === rising ? sign : -sign
  }
  return Number(!!b.sinks) - Number(!!a.sinks)
}

function topoRankGoal(items: DepthGoal[], eye: Vec3, boxes = items.map((x) => bbox2D(x.seen))) {
  const n = items.length
  const adj: number[][] = items.map(() => [])
  const indeg = Array(n).fill(0)
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (disjointBoxes(boxes[i]!, boxes[j]!) || !polygonsOverlap(items[i]!.seen, items[j]!.seen))
        continue
      const dir =
        byLayer(items[i]!, items[j]!) ||
        compareRayDepth(items[i]!, items[j]!, eye) ||
        planeCompare(items[i]!, items[j]!, eye)
      if (dir === 0) continue
      const [from, to] = dir === 1 ? [j, i] : [i, j]
      adj[from]!.push(to)
      indeg[to]++
    }
  }
  const ranks = Array(n).fill(0)
  const done = Array(n).fill(false)
  for (let step = 0; step < n; step++) {
    let pick = -1
    for (let i = 0; i < n; i++) {
      if (!done[i] && indeg[i] === 0 && (pick === -1 || items[i]!.depth > items[pick]!.depth)) {
        pick = i
      }
    }
    if (pick === -1) {
      for (let i = 0; i < n; i++) {
        if (!done[i] && (pick === -1 || items[i]!.depth > items[pick]!.depth)) pick = i
      }
    }
    done[pick] = true
    ranks[pick] = step
    for (const next of adj[pick]!) indeg[next]--
  }
  return ranks
}

export function sortDepthGraph(
  items: DepthItem[],
  eye: Vec3,
  prev: DepthGraph = EMPTY_GRAPH,
  ignoreCoplanar = false,
  bounds?: Array<[number, number]>
): { order: number[]; last: DepthGraph } {
  const n = items.length
  const prevRank = items.map((it) => prev.ranks.get(it.key))
  const further = (a: number, b: number) => {
    const ra = prevRank[a]
    const rb = prevRank[b]
    return ra !== undefined && rb !== undefined ? ra < rb : items[a]!.depth > items[b]!.depth
  }

  const goals: DepthGoal[] = items.map((it) => (it.goal ? { ...it, ...it.goal } : it))
  const goalBoxes = goals.map((g) => bbox2D(g.seen))
  let goalRanksCache: number[] | null = null
  const goalRanks = () => (goalRanksCache ??= topoRankGoal(goals, eye, goalBoxes))

  const adj: number[][] = items.map(() => [])
  const seen = new Int32Array(n)
  const stack = new Int32Array(n)
  let stamp = 0

  const canReach = (start: number, target: number) => {
    seen[start] = ++stamp
    stack[0] = start
    let top = 1
    while (top) {
      const cur = stack[--top]!
      if (cur === target) return true
      for (const nxt of adj[cur]!) {
        if (seen[nxt] !== stamp) {
          seen[nxt] = stamp
          stack[top++] = nxt
        }
      }
    }
    return false
  }

  const keyIndex = new Map(items.map((it, idx) => [it.key, idx]))
  for (const [idx, it] of items.entries()) {
    const uIdx = it.under === undefined ? undefined : keyIndex.get(it.under)
    if (uIdx !== undefined && convexIntersects(it.seen, items[uIdx]!.seen)) {
      adj[idx]!.push(uIdx)
    }
  }

  const shares = new Map<string, number>()
  const boxes = items.map((it) => bbox2D(it.seen))
  const areas = items.map((it) => Math.abs(polygonArea(it.seen)))
  const coplanarPairs: Array<[number, number]> = []
  const unresolvedPairs: Array<[number, number]> = []
  const stickyEdges: Array<{ first: number; then: number; share: number }> = []

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (disjointBoxes(boxes[i]!, boxes[j]!) || !polygonsOverlap(items[i]!.seen, items[j]!.seen))
        continue
      const [a, b] = items[i]!.key < items[j]!.key ? [i, j] : [j, i]
      const forced =
        byLayer(items[a]!, items[b]!) ||
        byLayer({ layer: items[a]!.sets }, { layer: items[b]!.sets }) ||
        byRiseSink(items[a]!, items[b]!) ||
        goalLayerTiebreak(items[a]!, items[b]!)
      const pairKey = `${items[a]!.key}:${items[b]!.key}`
      if (forced) {
        adj[forced === 1 ? b : a]!.push(forced === 1 ? a : b)
        shares.set(pairKey, 1)
        continue
      }
      const minArea = Math.min(areas[i]!, areas[j]!)
      const inter = clipPolygon(items[i]!.seen, items[j]!.seen)
      const share = minArea > 0 ? Math.abs(polygonArea(inter)) / minArea : 0
      shares.set(pairKey, share)

      const ra = prevRank[a]
      const rb = prevRank[b]
      const inBounds = !bounds || convexIntersects(inter, bounds)
      const coplanar = !ignoreCoplanar && areCoplanar(items[a]!, items[b]!, eye)
      if (coplanar) coplanarPairs.push([a, b])
      const thresh = coplanar ? 0 : SHARE_THRESHOLD
      const keepPrev =
        inBounds &&
        share > thresh &&
        (prev.shares.get(pairKey) ?? 0) > thresh &&
        ra !== undefined &&
        rb !== undefined
      const metWinner = coplanar && inBounds ? prev.met?.get(pairKey) : undefined
      if (keepPrev) {
        stickyEdges.push({ first: ra < rb ? a : b, then: ra < rb ? b : a, share })
      } else if (metWinner !== undefined) {
        const wIdx = metWinner === items[a]!.key ? a : b
        stickyEdges.push({ first: wIdx === a ? b : a, then: wIdx, share })
      } else {
        unresolvedPairs.push([a, b])
      }
    }
  }

  for (const { first, then } of stickyEdges.sort((x, y) => y.share - x.share)) {
    if (!canReach(then, first)) adj[first]!.push(then)
  }

  for (const [a, b] of unresolvedPairs) {
    const ga = goals[a]!
    const gb = goals[b]!
    const gDir =
      ignoreCoplanar && !disjointBoxes(goalBoxes[a]!, goalBoxes[b]!) && polygonsOverlap(ga.seen, gb.seen)
        ? byLayer(ga, gb) || compareRayDepth(ga, gb, eye) || planeCompare(ga, gb, eye)
        : 0
    const rayDir =
      items[a]!.under !== undefined && items[a]!.under === items[b]!.under
        ? 0
        : compareRayDepth(items[a]!, items[b]!, eye)
    const dir = rayDir && (!gDir || gDir === rayDir) ? rayDir : 0
    const [from, to] =
      dir === 1 ? [b, a] : dir === -1 || goalRanks()[a]! < goalRanks()[b]! ? [a, b] : [b, a]
    if (!canReach(to, from)) adj[from]!.push(to)
  }

  const indeg = Array(n).fill(0)
  for (const list of adj) for (const to of list) indeg[to]++
  const order: number[] = []
  const placed = Array(n).fill(false)
  for (let step = 0; step < n; step++) {
    let pick = -1
    for (let i = 0; i < n; i++) {
      if (!placed[i] && indeg[i] === 0 && (pick === -1 || further(i, pick))) pick = i
    }
    placed[pick] = true
    order.push(pick)
    for (const nxt of adj[pick]!) indeg[nxt]--
  }

  const ranks = new Map(order.map((idx, r) => [items[idx]!.key, r]))
  const met = new Map(prev.met)
  for (const [a, b] of coplanarPairs) {
    const ka = items[a]!.key
    const kb = items[b]!.key
    met.set(`${ka}:${kb}`, ranks.get(ka)! > ranks.get(kb)! ? ka : kb)
  }

  return { order, last: { ranks, shares, met } }
}

export function encodeDepthGraph(g: DepthGraph): Float64Array {
  const metEntries = g.met ? [...g.met] : []
  const arr = new Float64Array(3 + 2 * g.ranks.size + 3 * g.shares.size + 3 * metEntries.length)
  let ptr = 0
  arr[ptr++] = g.ranks.size
  for (const [k, v] of g.ranks) {
    arr[ptr++] = k
    arr[ptr++] = v
  }
  for (const mapEntries of [[...g.shares], metEntries]) {
    arr[ptr++] = mapEntries.length
    for (const [pair, val] of mapEntries) {
      const [a, b] = pair.split(':')
      arr[ptr++] = Number(a)
      arr[ptr++] = Number(b)
      arr[ptr++] = val
    }
  }
  return arr
}

export function decodeDepthGraph(arr: Float64Array): DepthGraph {
  let ptr = 0
  const ranks = new Map<number, number>()
  for (let n = arr[ptr++]!; n > 0; n--, ptr += 2) {
    ranks.set(arr[ptr]!, arr[ptr + 1]!)
  }
  const readPairs = () => {
    const map = new Map<string, number>()
    for (let n = arr[ptr++]!; n > 0; n--, ptr += 3) {
      map.set(`${arr[ptr]}:${arr[ptr + 1]}`, arr[ptr + 2]!)
    }
    return map
  }
  const shares = readPairs()
  const met = readPairs()
  return met.size ? { ranks, shares, met } : { ranks, shares }
}
