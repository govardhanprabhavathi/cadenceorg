import { clamp, lerp } from './math'

export type DistortionMode = 'off' | 'flare' | 'prism' | 'bend'

export const DISTORTION_SPEC = {
  looks: {
    bend: { reach: 45, smear: 18, split: 12 },
    prism: { reach: 55, smear: 30, split: 40 },
    flare: { reach: 42, smear: 44, split: 32 },
    tunnel: { reach: 45, smear: 10, split: 6 },
  },
  modes: [
    { mode: 'bend', keys: [[0, 0], [0.3, 190], [0.45, 137]] },
    { mode: 'prism', keys: [[0.45, 163], [0.54, 219], [0.62, 159]] },
    { mode: 'flare', keys: [[0.62, 203], [0.71, 260], [0.8, 187]] },
    { mode: 'tunnel', keys: [[0.8, 88], [0.9, 120], [1, 87]] },
  ] as const,
  blends: 0.08,
  calms: [0, 0.07] as [number, number],
  dark: [0.08, 0.3] as [number, number],
  lightens: [0, 0.05] as [number, number],
}

export const DISTORTION_MODES: DistortionMode[] = ['off', 'flare', 'prism', 'bend']
const BEND_K = 1.2

const quintic = (x: number) => {
  const t = clamp(x, 0, 1)
  return t * t * t * (t * (6 * t - 15) + 10)
}

function sampleKeys(keys: readonly (readonly [number, number])[], t: number): number {
  if (t <= keys[0]![0]) return keys[0]![1]
  for (let i = 1; i < keys.length; i++) {
    const [a, b] = [keys[i - 1]!, keys[i]!]
    if (t <= b[0]) return lerp(a[1], b[1], quintic((t - a[0]) / (b[0] - a[0])))
  }
  return keys[keys.length - 1]![1]
}

export type DistortionUniforms = Record<'bend' | 'prism' | 'flare' | 'tunnel', [number, number, number]>

export function evaluateDistortion(progress: number): {
  look: DistortionUniforms
  mode: number
  amount: number
} {
  const look: Record<string, [number, number, number]> = {
    bend: [0, 0, 0],
    prism: [0, 0, 0],
    flare: [0, 0, 0],
    tunnel: [0, 0, 0],
  }

  const weights = DISTORTION_SPEC.modes.map((entry, idx) => {
    const start = idx === 0 ? -Infinity : entry.keys[0][0]
    const next = DISTORTION_SPEC.modes[idx + 1]
    const end = next ? next.keys[0][0] : Infinity
    return (
      (idx === 0 ? 1 : quintic((progress - start + DISTORTION_SPEC.blends / 2) / DISTORTION_SPEC.blends)) *
      (1 - (next ? quintic((progress - end + DISTORTION_SPEC.blends / 2) / DISTORTION_SPEC.blends) : 0))
    )
  })

  let modeScore = 0
  let totalAmount = 0

  for (const [idx, entry] of DISTORTION_SPEC.modes.entries()) {
    const w = weights[idx]!
    const val = sampleKeys(entry.keys, progress)
    const { reach, smear, split } = DISTORTION_SPEC.looks[entry.mode]
    const strength = entry.mode === 'bend' || entry.mode === 'tunnel' ? (val / 100) * BEND_K : val / 100
    const rays =
      ((smear + split) / 1080) * (entry.mode === 'prism' ? val / 100 : Math.min(1, val / 100))
    look[entry.mode] = [strength * w, reach / 100, rays * w]
    modeScore += w * DISTORTION_MODES.indexOf(entry.mode === 'tunnel' ? 'bend' : entry.mode)
    totalAmount += w * val
  }

  return {
    look: look as DistortionUniforms,
    mode: modeScore,
    amount: progress <= 0 ? 0 : totalAmount,
  }
}

export function calmDistortionLook(look: DistortionUniforms, calmProgress: number): DistortionUniforms {
  const [a, b] = DISTORTION_SPEC.calms
  const k = 1 - quintic((calmProgress - a) / (b - a))
  return {
    bend: [look.bend[0] * k, look.bend[1], look.bend[2] * k],
    prism: [look.prism[0] * k, look.prism[1], look.prism[2] * k],
    flare: [look.flare[0] * k, look.flare[1], look.flare[2] * k],
    tunnel: [look.tunnel[0] * k, look.tunnel[1], look.tunnel[2] * k],
  }
}
