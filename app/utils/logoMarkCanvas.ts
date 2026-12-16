export const MARK_GEOMETRY = {
  n: 24,
  elev: 22,
  f: 17.6503,
  cy: 9.4349,
  gap: 0.176,
  greys: [0, 5, 15, 29, 45, 64, 84, 102, 119, 133, 143, 148],
  radius: 5.17 / 22,
}

const GROUND_FILL = { dark: '#fff', light: '#000' } as const
const R_IN = 1
const R_OUT = 2
const CARD_H = 1.36
const CAM_Z = 5.2
const STEP_DEG = 360 / MARK_GEOMETRY.n

export const MARK_ANIM = {
  card: 1.2,
}

function shadeForAngle(deg: number): number {
  const t = (Math.abs((((deg + 180) % 360) + 360) % 360 - 180) - STEP_DEG / 2) / STEP_DEG
  const greys = MARK_GEOMETRY.greys
  if (t <= 0) return greys[0]!
  const idx = Math.floor(t)
  if (idx >= greys.length - 1) return greys[greys.length - 1]!
  return greys[idx]! + (greys[idx + 1]! - greys[idx]!) * (t - idx)
}

function buildQuads(rotationDeg: number) {
  const elevRad = (MARK_GEOMETRY.elev * Math.PI) / 180
  const cosE = Math.cos(elevRad)
  const sinE = Math.sin(elevRad)

  const project = (r: number, rad: number, yVal: number) => {
    const px = r * Math.sin(rad)
    const py = yVal - CARD_H / 2
    const pz = r * Math.cos(rad)
    const yCam = py * cosE - pz * sinE
    const depth = CAM_Z - (py * sinE + pz * cosE)
    return {
      x: 11 + (MARK_GEOMETRY.f * px) / depth,
      y: MARK_GEOMETRY.cy - (MARK_GEOMETRY.f * yCam) / depth,
      depth,
    }
  }

  const quads: Array<{ deg: number; quad: Array<{ x: number; y: number }>; depth: number }> = []
  for (let i = 0; i < MARK_GEOMETRY.n; i++) {
    const deg = STEP_DEG / 2 + STEP_DEG * i + rotationDeg
    const rad = (deg * Math.PI) / 180
    const pts = [
      project(R_IN, rad, CARD_H),
      project(R_OUT, rad, CARD_H),
      project(R_OUT, rad, 0),
      project(R_IN, rad, 0),
    ]
    quads.push({
      deg,
      quad: pts.map(({ x, y }) => ({ x, y })),
      depth: project(1.5, rad, CARD_H / 2).depth,
    })
  }
  return quads.sort((a, b) => b.depth - a.depth)
}

export function carouselAngleAt(seconds: number): number {
  return ((STEP_DEG * seconds) / MARK_ANIM.card) % 360
}

export function drawLogoMark(
  ctx: CanvasRenderingContext2D,
  size: number,
  rotationDeg: number,
  tone: 'light' | 'dark' = 'dark'
) {
  const scale = size / 22
  ctx.fillStyle = GROUND_FILL[tone]
  ctx.beginPath()
  ctx.roundRect(0, 0, size, size, size * MARK_GEOMETRY.radius)
  ctx.fill()
  ctx.lineJoin = 'round'
  ctx.lineWidth = MARK_GEOMETRY.gap * scale
  ctx.strokeStyle = GROUND_FILL[tone]

  for (const item of buildQuads(rotationDeg)) {
    const raw = Math.round(shadeForAngle(item.deg))
    const v = tone === 'dark' ? raw : 255 - raw
    ctx.beginPath()
    item.quad.forEach(({ x, y }, idx) => {
      if (idx === 0) ctx.moveTo(x * scale, y * scale)
      else ctx.lineTo(x * scale, y * scale)
    })
    ctx.closePath()
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.fill()
    ctx.stroke()
  }
}

export const drawLogoMarkCanvas = drawLogoMark
