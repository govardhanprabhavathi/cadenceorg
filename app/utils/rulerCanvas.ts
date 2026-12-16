const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export const RULER_CONFIG = {
  pitch: 11,
  rest: 10,
  full: 20,
  least: 88,
  ramp: 55,
}

export interface RulerTick {
  y: number
  length: number
  swell: number
}

export function computeTicks(height: number, pitch: number): { count: number; first: number } {
  if (height < 1 || pitch <= 0) return { count: 0, first: 0 }
  const count = Math.floor((height - 1) / pitch) + 1
  return { count, first: (height - 1 - (count - 1) * pitch) / 2 }
}

export function thumbLength(track: number, view: number, limit: number, least: number): number {
  if (limit <= 0) return track
  return Math.min(track, Math.max(least, (track * view) / (view + limit)))
}

export function thumbMiddle(progress: number, track: number, thumbLen: number): number {
  return thumbLen / 2 + clamp01(progress) * (track - thumbLen)
}

export function progressFromY(y: number, track: number, thumbLen: number, grabOffset = 0): number {
  const span = track - thumbLen
  return span > 0 ? clamp01((y - grabOffset - thumbLen / 2) / span) : 0
}

export function swellAt(dy: number, thumbLen: number, ramp: number): number {
  const d = Math.abs(dy) - thumbLen / 2
  if (d <= 0) return 1
  if (d >= ramp) return 0
  return 0.5 + 0.5 * Math.cos((Math.PI * d) / ramp)
}

export function readCssHexColor(varName: string): [number, number, number] {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim()
    .replace('#', '')
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16) || 0) as [
    number,
    number,
    number,
  ]
}

export function paintRuler(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  ticks: RulerTick[],
  align: 'left' | 'right',
  [restRgb, activeRgb]: [[number, number, number], [number, number, number]]
) {
  const dpr = window.devicePixelRatio || 1
  const w = Math.max(1, Math.round(width * dpr))
  const h = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  for (const { y, length, swell } of ticks) {
    if (length <= 0) continue
    const rgb = restRgb.map((c, idx) => Math.round(c + (activeRgb[idx]! - c) * swell))
    ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
    ctx.fillRect(align === 'left' ? 0 : width - length, y, length, 1)
  }
}
