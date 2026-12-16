import { clamp, lerp, smoothstep } from './math'
import { SECTION_LENGTHS } from './timeline'

const TO_DEVICES_SEC = 3 / SECTION_LENGTHS.devices
const DEG_TO_RAD = Math.PI / 180

export const DEVICES_SPEC = {
  clear: [0, 0.08 * TO_DEVICES_SEC] as [number, number],
  warp: {
    cut: 0.24 * TO_DEVICES_SEC,
    lead: 0.16 * TO_DEVICES_SEC,
    tail: 0.24 * TO_DEVICES_SEC,
    k: 22,
    zoom: 1.3,
  },
  shot: [0.24 * TO_DEVICES_SEC, 0.9333 * TO_DEVICES_SEC] as [number, number],
  frames: 360,
  words: [0.47 * TO_DEVICES_SEC, 0.57 * TO_DEVICES_SEC] as [number, number],
  sheet: [0.6 * TO_DEVICES_SEC, 0.78 * TO_DEVICES_SEC] as [number, number],
  phone: 1.466,
  fov: 2 * Math.atan((18 / 70) * (9 / 16)),
  alive: {
    from: [0.52 * TO_DEVICES_SEC, 0.6 * TO_DEVICES_SEC] as [number, number],
    rise: 0.015,
    period: 5,
    sway: 0.8,
    turn: 8,
    tilt: 5,
    follow: 10,
  },
  aspect: 16 / 9,
  apart: 0.55,
}

const band = (v: number, [a, b]: [number, number]) => clamp((v - a) / (b - a), 0, 1)
const easeOutQuart = (x: number) => 1 - (1 - x) ** 4
const easeOutSine = (x: number) => Math.sin((x * Math.PI) / 2)
const easeInCubic = (x: number) => x ** 3
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const mixRange = (
  x: number,
  a: number,
  b: number,
  from: number,
  to: number,
  ease: (t: number) => number
) => lerp(from, to, ease(clamp((x - a) / (b - a), 0, 1)))

export function computeDevicesWarp(progress: number) {
  const { cut, lead, tail, k, zoom } = DEVICES_SPEC.warp
  if (progress < cut - lead || progress >= cut + tail) return { k: 0, z: 1 }
  if (progress < cut) {
    const u = (progress - (cut - lead)) / lead
    return { k: k * u ** 4, z: 1 + zoom * u ** 2.6 }
  }
  const u = (progress - cut) / tail
  return { k: k * (1 - u) ** 4.2, z: 1 + 0.1 * (1 - u) ** 3 }
}

export function computeAlivePhoneOffset(
  progress: number,
  elapsedSec: number,
  pointerNorm: { x: number; y: number }
) {
  const a = DEVICES_SPEC.alive
  const weight = smoothstep(a.from[0], a.from[1], progress)
  if (weight === 0) return { y: 0, turn: 0, tilt: 0 }
  const angle = (2 * Math.PI * elapsedSec) / a.period
  return {
    y: weight * a.rise * Math.sin(angle),
    turn: weight * a.turn * DEG_TO_RAD * clamp(pointerNorm.x, -1, 1),
    tilt: weight * DEG_TO_RAD * (a.sway * Math.sin(angle - 0.6) - a.tilt * clamp(pointerNorm.y, -1, 1)),
  }
}

export const devicesPxPerWorldUnit = (viewHeight: number, dist: number) =>
  viewHeight / (2 * dist * Math.tan(DEVICES_SPEC.fov / 2))

export function computeDevicesPose(
  progress: number,
  view: { width: number; height: number },
  frameRect: { left: number; top: number; width: number; height: number }
) {
  const s = DEVICES_SPEC
  const frame = 1 + (s.frames - 1) * band(progress, s.shot)
  const targetDist =
    (s.phone * view.height) / (2 * Math.tan(s.fov / 2) * frameRect.height)
  const unitPerPx = 1 / devicesPxPerWorldUnit(view.height, targetDist)
  const targetX = (frameRect.left + frameRect.width / 2 - view.width / 2) * unitPerPx
  const targetY = -(frameRect.top + frameRect.height / 2 - view.height / 2) * unitPerPx

  const focusU = easeInOutCubic(clamp((frame - 76) / 94, 0, 1))
  const distance = frame < 76 ? mixRange(frame, 1, 76, 8.8, 8.2, (x) => x) : lerp(8.2, targetDist, focusU)

  const mainPhone = {
    x: targetX * focusU,
    y: targetY * focusU,
    z: 0,
    turn: mixRange(frame, 1, 158, -520 * DEG_TO_RAD, 0, easeOutQuart),
    tilt: mixRange(frame, 1, 158, 10 * DEG_TO_RAD, 0, easeOutQuart),
    lean: 0,
  }

  const spread = clamp(view.width / view.height / s.aspect, s.apart, 1)
  const sidePhone = (xBase: number, leanDeg: number, turnDeg: number, xOut: number) => {
    const away = easeInCubic(clamp((frame - 72) / 78, 0, 1))
    return {
      x: lerp(xBase * spread, xOut, away),
      y: 0,
      z: -lerp(0.35, 1.2, away),
      turn: mixRange(frame, 1, 240, (turnDeg - 470) * DEG_TO_RAD, turnDeg * DEG_TO_RAD, easeOutSine),
      tilt: mixRange(frame, 1, 240, 8 * DEG_TO_RAD, 4 * DEG_TO_RAD, easeOutSine),
      lean: leanDeg * DEG_TO_RAD,
    }
  }

  return {
    distance,
    phones: [mainPhone, sidePhone(-1.28, -5, 120, -4.6), sidePhone(1.28, 6, 300, 4.6)],
    sheet: easeInOutCubic(band(progress, s.sheet)),
  }
}
