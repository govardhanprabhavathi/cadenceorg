export interface SpringState {
  x: number
  v: number
}

export function stepSpring(
  { x, v }: SpringState,
  target: number,
  dt: number,
  omega: number
): SpringState {
  const dx = x - target
  const b = v + omega * dx
  const decay = Math.exp(-omega * dt)
  return {
    x: target + (dx + b * dt) * decay,
    v: (v - omega * b * dt) * decay,
  }
}

export function isSpringSettled(state: SpringState, target: number): boolean {
  return Math.abs(state.x - target) < 1e-5 && Math.abs(state.v) < 1e-4
}

export function makeSpringEase(damping = 0.42, settleAt = 0.85): (u: number) => number {
  const k = Math.log(100) / settleAt
  const w = (k / damping) * Math.sqrt(1 - damping * damping)
  return (u: number) => {
    if (u <= 0) return 0
    if (u >= 1) return 1
    const env = Math.exp(-k * u) * (Math.cos(w * u) + (k / w) * Math.sin(w * u))
    const t = Math.max(0, (u - settleAt) / (1 - settleAt))
    return 1 - env * (1 - t * t * t * (t * (6 * t - 15) + 10))
  }
}

export const stepSpringSecondOrder = stepSpring
export const springSettled = isSpringSettled
export const skewEase = makeSpringEase
