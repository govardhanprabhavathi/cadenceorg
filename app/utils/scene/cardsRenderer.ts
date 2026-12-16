import * as THREE from 'three'
import { FOCAL_LEN, PAPER_DEFAULT, type CardLens, type CardPose } from '~/utils/story/math'
import { softCap, wrapAxis, wrapPhase } from '~/utils/story/paper'

const GRID_DIVS = 28
const DEPTH_RANGE = { near: 10, far: FOCAL_LEN * 40 }
const CURVATURE_CAP = { least: 0.5, follows: 0.08 }
const EMPTY_TEX = new THREE.Texture()

const CARD_VERT = `
uniform vec3 ring;
attribute vec3 iAt;
attribute vec4 iQ;
attribute vec4 iShape;
attribute vec4 iPaper;
attribute vec4 iLens;
attribute vec4 iTube;
attribute vec4 iWay;
attribute vec4 iLook;
attribute vec4 iDrum;
attribute vec4 iMore;
attribute float iLayer;
uniform float slots;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vLit;
flat varying vec4 vCut;
flat varying vec4 vLook;

vec3 turned(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

vec3 laneAt(float a, vec4 drum) {
  float over = abs(a) - drum.y;
  if (over <= 0.0) return vec3(a, 0.0, 0.0);
  float turn = min(over / drum.z, 1.5707963);
  return vec3(sign(a) * (drum.y + drum.z * sin(turn)), -drum.z * (1.0 - cos(turn)), sign(a) * turn);
}

void main() {
  vUv = uv;
  vCut = vec4(iShape.zw, iLook.x, iShape.x / iShape.y);
  vLook = vec4(iLook.yzw, iLayer);
  vec2 dims = iShape.xy;
  float bend = iPaper.x;
  float axis = iPaper.y;
  float flutter = iPaper.z;
  float size = iLens.w;
  vec4 drum = iDrum;
  vec2 drawn = position.xy * dims;
  float c = cos(axis);
  float s = sin(axis);
  float across = drawn.x * c + drawn.y * s;
  float length = -drawn.x * s + drawn.y * c;
  float bent = across;
  float z = 0.0;
  float tilt = 0.0;
  if (abs(bend) > 1e-4) {
    float r = dims.x / bend;
    tilt = across / r;
    bent = r * sin(tilt);
    z = r * (1.0 - cos(tilt));
  }
  float k = 3.14159265 / max(dims.x, dims.y);
  float wave = length * k + iPaper.w;
  z += flutter * sin(wave);
  vec3 lie = normalize(vec3(-sin(tilt), -flutter * k * cos(wave), cos(tilt)));
  vec3 local = vec3(bent * c - length * s, bent * s + length * c, z);
  float darker = 0.0;
  if (drum.w > 0.0) {
    vec3 m = laneAt(drum.x, drum);
    vec3 p = laneAt(drum.x + drawn.y, drum);
    float up = p.x - m.x;
    float back = p.y - m.y;
    vec3 rolled = vec3(drawn.x, up * cos(m.z) - back * sin(m.z), up * sin(m.z) + back * cos(m.z));
    local = mix(local, rolled, drum.w);
    darker = drum.w * iMore.x * min(1.0, 1.0 - cos(p.z));
  }
  vec3 world = iAt + turned(iQ, local * size);
  vec3 normal = normalize(turned(iQ, vec3(lie.x * c - lie.y * s, lie.x * s + lie.y * c, lie.z)));
  float shown = 1.0;
  if (iTube.w > 0.0) {
    float toward = iTube.x;
    vec2 heading = iWay.xy;
    float rc = cos(iTube.z);
    float rs = sin(iTube.z);
    vec2 d = vec2(drawn.x * rc - drawn.y * rs, drawn.x * rs + drawn.y * rc) * iTube.w;
    vec2 side = vec2(-heading.y, heading.x);
    float at = iTube.y + dot(d, heading);
    float top = ring.y * 1.5707963;
    float off = ring.y * ${(Math.PI - PAPER_DEFAULT.fovRad).toFixed(6)};
    float rho = ring.x - ring.y;
    float h = at;
    vec2 goes = vec2(0.0, 1.0);
    if (at >= 0.0) {
      float t = 3.14159265 - min(at, off) / ring.y;
      float past = max(0.0, at - off);
      goes = vec2(sin(t), -cos(t));
      rho = ring.x + ring.y * cos(t) + past * goes.x;
      h = ring.y * sin(t) + past * goes.y;
    }
    vec3 tube = vec3(heading * rho + side * dot(d, side) + iWay.zw, ring.z - ring.y + h);
    world = mix(tube, world, toward);
    normal = normalize(mix(vec3(heading * -goes.y, goes.x), normal, toward));
    shown = mix(smoothstep(0.0, 0.42 * top, at), 1.0, toward);
  }
  vNormal = mat3(viewMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  float far = clamp((gl_Position.w - iMore.z) / (iMore.w - iMore.z), 0.0, 1.0);
  vLit = vec3(shown, darker, (slots - 1.0 - iMore.y + 0.999 * far) / slots);
  gl_Position.xy = gl_Position.xy * iLens.x + iLens.yz * gl_Position.w;
}
`

const CARD_FRAG = `
precision highp sampler2DArray;
#ifdef LAYERED
uniform sampler2DArray layers;
#else
uniform sampler2D one;
#endif
uniform float shade;
uniform vec4 box;
uniform float boxRound;
uniform vec4 frame;
uniform vec3 ground;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vLit;
flat varying vec4 vCut;
flat varying vec4 vLook;

void main() {
  if (vLit.x < 0.003) discard;
  float corner = vCut.z;
  float clip = vLook.x;
  vec2 uv = vUv;
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) {
    uv.x = 1.0 - uv.x;
    n = -n;
  }
  vec2 at = 0.5 + (uv - 0.5) * vCut.xy;
#ifdef LAYERED
  vec4 col = texture(layers, vec3(at, vLook.w));
#else
  vec4 col = texture2D(one, at);
#endif
  vec2 px = max(fwidth(vUv), vec2(1e-6));
  vec2 halfSize = 0.5 / px;
  float r = 0.5 * corner * (1.0 / px.x + vCut.w / px.y);
  vec2 q = abs(vUv - 0.5) / px - (halfSize - r);
  float inside = r - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
  col.rgb *= 1.0 - 0.14 * (1.0 - smoothstep(0.0, 1.4, inside));
  float lit = dot(n, normalize(vec3(-0.35, 0.5, 0.8)));
  float dim = 1.0 - shade * (1.0 - smoothstep(-0.1, 0.8, lit));
  float keep = 1.0;
  if (clip > 0.0) {
    vec4 b = clip > 1.0 ? frame : box;
    vec2 f = gl_FragCoord.xy;
    float br = clip > 1.0 ? 0.0 : boxRound;
    if (br > 0.0) {
      vec2 o = abs(f - 0.5 * (b.xy + b.zw)) - (0.5 * (b.zw - b.xy) - br);
      keep = clamp(br - length(max(o, 0.0)) - min(max(o.x, o.y), 0.0) + 0.5, 0.0, 1.0);
    } else
      keep = clamp(f.x - b.x + 0.5, 0.0, 1.0) * clamp(b.z - f.x + 0.5, 0.0, 1.0) *
        clamp(f.y - b.y + 0.5, 0.0, 1.0) * clamp(b.w - f.y + 0.5, 0.0, 1.0);
  }
  float a = vLit.x * clamp(inside, 0.0, 1.0) * keep * vLook.z;
  if (a < 0.004) discard;
  gl_FragDepthEXT = vLit.z;
  gl_FragColor = vec4(mix(col.rgb * dim * (1.0 - vLit.y), ground, vLook.y), a);
}
`

function capBendAndFlutter(bend: number, flutter: number, w: number, h: number): [number, number] {
  const k = Math.PI / Math.max(w, h)
  const total = Math.abs(bend) / w + Math.abs(flutter) * k * k
  const limit = 1 / (CURVATURE_CAP.least * w)
  if (total <= limit / 2) return [bend, flutter]
  const s = softCap(total, limit, limit / 2) / total
  return [bend * s, flutter * s]
}

interface SmoothPaperState {
  bend: number
  flutter: number
  axis: number
  phase: number
}

function smoothPaperState(
  prev: SmoothPaperState | undefined,
  next: SmoothPaperState,
  dt: number
): SmoothPaperState {
  if (!prev || dt <= 0) return next
  const k = 1 - Math.exp(-Math.min(dt, 0.1) / CURVATURE_CAP.follows)
  return {
    bend: prev.bend + (next.bend - prev.bend) * k,
    flutter: prev.flutter + (next.flutter - prev.flutter) * k,
    axis: prev.axis + wrapAxis(next.axis - prev.axis) * k,
    phase: prev.phase + wrapPhase(next.phase - prev.phase) * k,
  }
}

function depthBounds(card: CardPose, w: number, h: number, flutter: number, radii: { a: number }) {
  const halfDiag = Math.hypot(w, h) / 2
  const span = card.size * (halfDiag + Math.abs(flutter))
  let minZ = card.at[2] - span
  let maxZ = card.at[2] + span
  if (card.tube) {
    const a = radii.a / PAPER_DEFAULT.corner
    const centerZ = FOCAL_LEN - FOCAL_LEN / PAPER_DEFAULT.corner - a
    const tubeSpan = a + Math.abs(card.tube.along) + card.tube.size * halfDiag
    minZ = Math.min(minZ, centerZ - tubeSpan)
    maxZ = Math.max(maxZ, centerZ + tubeSpan)
  }
  const clipDepth = (d: number) => Math.min(DEPTH_RANGE.far, Math.max(DEPTH_RANGE.near, d))
  const dNear = clipDepth(FOCAL_LEN - maxZ)
  return [dNear, Math.max(dNear + 0.001, clipDepth(FOCAL_LEN - minZ))] as const
}

export interface TextureSlot {
  texture: THREE.Texture
  aspect: number
}

export async function packTextureArray(
  slots: TextureSlot[],
  yieldFrame: () => Promise<void> = async () => {}
) {
  const firstImg = slots[0]?.texture.image as { width?: number; height?: number } | undefined
  if (!firstImg?.width || !firstImg.height || typeof document === 'undefined') return null
  const [w, h] = [firstImg.width, firstImg.height]
  const matching = slots.flatMap((s, idx) => {
    const img = s.texture.image as { width?: number; height?: number } | undefined
    return img?.width === w && img?.height === h ? [idx] : []
  })

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const rowBytes = w * 4
  const pixels = new Uint8Array(w * h * 4 * matching.length)

  for (const [layerIdx, slotIdx] of matching.entries()) {
    if (layerIdx) await yieldFrame()
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(slots[slotIdx]!.texture.image as CanvasImageSource, 0, 0)
    const data = ctx.getImageData(0, 0, w, h).data
    for (let y = 0; y < h; y++) {
      pixels.set(data.subarray((h - 1 - y) * rowBytes, (h - y) * rowBytes), (layerIdx * h + y) * rowBytes)
    }
  }

  const arrayTex = new THREE.DataArrayTexture(pixels, w, h, matching.length)
  arrayTex.colorSpace = ''
  arrayTex.magFilter = THREE.LinearFilter
  arrayTex.minFilter = THREE.LinearMipmapLinearFilter
  arrayTex.generateMipmaps = true
  arrayTex.anisotropy = slots[0]!.texture.anisotropy
  arrayTex.needsUpdate = true
  arrayTex.onUpdate = () => {
    ;(arrayTex.image as { data: unknown }).data = null
  }
  return {
    texture: arrayTex,
    layer: new Map(matching.map((slotIdx, layerIdx) => [slotIdx, layerIdx])),
  }
}

const ATTR_STRIDES = {
  iAt: 3,
  iQ: 4,
  iShape: 4,
  iPaper: 4,
  iLens: 4,
  iTube: 4,
  iWay: 4,
  iLook: 4,
  iDrum: 4,
  iMore: 4,
  iLayer: 1,
} as const

type AttrName = keyof typeof ATTR_STRIDES

export function createCardsRenderer(
  pictures: TextureSlot[],
  groundRgb: [number, number, number],
  atlas: Awaited<ReturnType<typeof packTextureArray>>
) {
  const scene = new THREE.Scene()
  const baseGeo = new THREE.PlaneGeometry(1, 1, GRID_DIVS, GRID_DIVS)
  const sharedUniforms = {
    ring: { value: new THREE.Vector3() },
    shade: { value: 0.3 },
    box: { value: new THREE.Vector4() },
    boxRound: { value: 0 },
    frame: { value: new THREE.Vector4() },
    ground: { value: new THREE.Vector3(...groundRgb) },
    slots: { value: 1 },
    layers: { value: atlas?.texture ?? null },
  }

  const batches: Array<{
    mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
    materials: { layered: THREE.ShaderMaterial; own: THREE.ShaderMaterial }
    arrays: Record<AttrName, Float32Array>
    room: number
  }> = []

  const makeInstancedGeo = (capacity: number) => {
    const g = new THREE.InstancedBufferGeometry()
    g.index = baseGeo.index
    g.setAttribute('position', baseGeo.getAttribute('position'))
    g.setAttribute('uv', baseGeo.getAttribute('uv'))
    const arrays = {} as Record<AttrName, Float32Array>
    for (const [name, stride] of Object.entries(ATTR_STRIDES) as Array<[AttrName, number]>) {
      arrays[name] = new Float32Array(capacity * stride)
      const attr = new THREE.InstancedBufferAttribute(arrays[name], stride)
      attr.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute(name, attr)
    }
    return { g, arrays }
  }

  const getBatch = (idx: number, needed: number) => {
    while (batches.length <= idx) {
      const { g, arrays } = makeInstancedGeo(64)
      const makeMat = (layered: boolean) =>
        new THREE.ShaderMaterial({
          uniforms: { ...sharedUniforms, one: { value: EMPTY_TEX } },
          defines: layered ? { LAYERED: 1 } : {},
          vertexShader: CARD_VERT,
          fragmentShader: CARD_FRAG,
          side: THREE.DoubleSide,
          transparent: true,
          forceSinglePass: true,
        })
      const materials = { layered: makeMat(true), own: makeMat(false) }
      const mesh = new THREE.Mesh(g, materials.layered)
      mesh.frustumCulled = false
      scene.add(mesh)
      batches.push({ mesh, materials, arrays, room: 64 })
    }
    const batch = batches[idx]!
    if (needed > batch.room) {
      const nextCap = Math.max(needed, 2 * batch.room)
      batch.mesh.geometry.dispose()
      const { g, arrays } = makeInstancedGeo(nextCap)
      batch.mesh.geometry = g
      batch.arrays = arrays
      batch.room = nextCap
    }
    return batch
  }

  let prevPaper = new Map<number, SmoothPaperState>()

  return {
    scene,
    update(
      cards: CardPose[],
      radii: { R: number; a: number },
      view: { width: number; height: number } & CardLens,
      clip: { box: [number, number, number, number]; frame: [number, number, number, number]; round?: number },
      dt = 0
    ) {
      const lastPaper = prevPaper
      prevPaper = new Map()
      sharedUniforms.ring.value.set(radii.R / PAPER_DEFAULT.corner, radii.a / PAPER_DEFAULT.corner, FOCAL_LEN - FOCAL_LEN / PAPER_DEFAULT.corner)
      sharedUniforms.box.value.set(...clip.box)
      sharedUniforms.boxRound.value = clip.round ?? 0
      sharedUniforms.frame.value.set(...clip.frame)
      sharedUniforms.slots.value = cards.length

      const batchKey = (pic: number) => (atlas?.layer.has(pic) ? -1 : pic)
      let batchIdx = -1
      let start = 0

      for (let i = 0; i <= cards.length; i++) {
        const sameRun = i < cards.length && i > start && batchKey(cards[i]!.picture) === batchKey(cards[start]!.picture)
        if (sameRun) continue
        if (i > start) {
          batchIdx++
          const count = i - start
          const batch = getBatch(batchIdx, count)
          const pic = cards[start]!.picture
          const isLayered = batchKey(pic) < 0
          batch.mesh.material = isLayered ? batch.materials.layered : batch.materials.own
          batch.materials.own.uniforms.one!.value = isLayered ? EMPTY_TEX : pictures[pic]!.texture
          batch.mesh.renderOrder = batchIdx
          batch.mesh.visible = true
          batch.mesh.geometry.instanceCount = count

          for (let k = 0; k < count; k++) writeInstance(batch.arrays, k, start + k)
          for (const attrName of Object.keys(ATTR_STRIDES) as AttrName[]) {
            const attr = batch.mesh.geometry.getAttribute(attrName) as THREE.InstancedBufferAttribute
            attr.clearUpdateRanges()
            attr.addUpdateRange(0, count * ATTR_STRIDES[attrName])
            attr.needsUpdate = true
          }
        }
        start = i
      }

      for (let b = batchIdx + 1; b < batches.length; b++) batches[b]!.mesh.visible = false

      function writeInstance(arrays: Record<AttrName, Float32Array>, instIdx: number, cardIdx: number) {
        const c = cards[cardIdx]!
        const set = (name: AttrName, ...vals: number[]) => arrays[name].set(vals, instIdx * ATTR_STRIDES[name])
        set('iAt', ...c.at)
        set('iQ', ...c.q)

        const { aspect } = pictures[c.picture]!
        const [pa, pb] = aspect >= 1 ? [1, 1 / aspect] : [aspect, 1]
        const [sw, sh] = c.shape ?? [pa, pb]
        const wider = sw / sh > pa / pb
        set('iShape', sw, sh, wider ? 1 : sw / sh / (pa / pb), wider ? pa / pb / (sw / sh) : 1)

        const [bend, flutter] = capBendAndFlutter(c.bend, c.flutter, sw, sh)
        const smoothed = smoothPaperState(lastPaper.get(c.key), { bend, flutter, axis: c.axis, phase: c.phase }, dt)
        prevPaper.set(c.key, smoothed)
        set('iPaper', smoothed.bend, smoothed.axis, smoothed.flutter, smoothed.phase)

        const lens = c.lens ?? view
        set('iLens', lens.zoom, (2 * lens.shift[0]) / view.width, (-2 * lens.shift[1]) / view.height, c.size)

        if (c.tube) {
          set('iTube', c.tube.toward, c.tube.along, c.tube.roll, c.tube.size)
          set('iWay', Math.cos(c.tube.heading), -Math.sin(c.tube.heading), ...c.tube.pushed)
        } else {
          set('iTube', 1, 0, 0, 0)
        }

        set('iLook', c.corner, c.clip > 1 ? 2 : +(c.clip > 0), c.haze, c.shows ?? 1)
        const d = c.drum
        if (d && d.weight > 0) {
          set('iDrum', d.middle / c.size, d.flat / c.size, d.radius / c.size, d.weight)
        } else {
          set('iDrum', 0, 0, 1, 0)
        }
        set('iMore', d && d.weight > 0 ? d.shade ?? 0 : 0, cardIdx, ...depthBounds(c, sw, sh, smoothed.flutter, radii))
        set('iLayer', atlas?.layer.get(c.picture) ?? 0)
      }
    },
    onLayers: (idx: number) => !!atlas?.layer.has(idx),
    async prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera, rt: THREE.WebGLRenderTarget) {
      if (atlas) renderer.initTexture(atlas.texture)
      const batch = getBatch(0, 1)
      const prevVis = batch.mesh.visible
      const prevMat = batch.mesh.material
      const prevCount = batch.mesh.geometry.instanceCount
      const jobs: Promise<unknown>[] = []
      for (const mat of [batch.materials.layered, batch.materials.own]) {
        batch.mesh.material = mat
        batch.mesh.visible = true
        batch.mesh.geometry.instanceCount = 0
        const prevRt = renderer.getRenderTarget()
        renderer.setRenderTarget(rt)
        jobs.push(renderer.compileAsync(scene, camera))
        renderer.setRenderTarget(prevRt)
      }
      batch.mesh.visible = prevVis
      batch.mesh.material = prevMat
      batch.mesh.geometry.instanceCount = prevCount
      await Promise.all(jobs)
    },
    dispose() {
      baseGeo.dispose()
      atlas?.texture.dispose()
      for (const b of batches) {
        b.mesh.geometry.dispose()
        b.materials.layered.dispose()
        b.materials.own.dispose()
      }
    },
  }
}
