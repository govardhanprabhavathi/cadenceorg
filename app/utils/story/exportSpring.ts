import { stepSpringSecondOrder } from './paper'

const JELLY_SPRING = {
  omega: (2 * Math.PI) / 0.6,
  zeta: 0.3,
}

const SUBSTEP = 1 / 240

export interface ExportJellyState {
  f: { x: number; v: number }
  out: { x: number; v: number }
}

export function createExportJellyState(f: number, out: number): ExportJellyState {
  return {
    f: { x: f, v: 0 },
    out: { x: out, v: 0 },
  }
}

export function stepExportJelly(
  state: ExportJellyState,
  target: { f: number; out: number },
  dt: number
): ExportJellyState {
  const k = JELLY_SPRING.omega * JELLY_SPRING.omega
  let { f, out } = state
  for (let rem = dt; rem > 1e-9; rem -= SUBSTEP) {
    const step = Math.min(SUBSTEP, rem)
    f = stepSpringSecondOrder(f, k * target.f, step, JELLY_SPRING.omega, JELLY_SPRING.zeta)
    out = stepSpringSecondOrder(out, k * target.out, step, JELLY_SPRING.omega, JELLY_SPRING.zeta)
  }
  return { f, out }
}

export type ExportSpringState = ExportJellyState
export const initExportSpring = createExportJellyState
export const stepExportSpring = stepExportJelly
