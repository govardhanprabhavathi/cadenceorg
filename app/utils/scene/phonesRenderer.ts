import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { DEVICES_SPEC } from '~/utils/story/devices'

const DEVICES_BASE = '/devices/'
const SCREEN_SPEC = {
  sheet: 168 / 874,
  bar: [797 / 874, 860 / 874, 16 / 402, 386 / 402] as const,
  round: 22,
  island: [0.342, 0.654, 0.019, 0.06] as const,
}
const GLASS_OPACITY = 0.06
const ENV_INTENSITY: Record<string, number> = {
  Frame: 0,
  Glass: 0,
  Island: 0,
}

const NEUTRAL_TONE_GLSL = `
vec3 neutralTone(vec3 color) {
  float x = min(color.r, min(color.g, color.b));
  color -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < 0.76) return color;
  float d = 0.24;
  float top = 1.0 - d * d / (peak + d - 0.76);
  color *= top / peak;
  return mix(color, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
}
`

const ISLAND_GLSL = `
float islandOf(vec2 uv) {
  vec2 size = vec2(402.0, 874.0);
  vec2 lo = vec2(${SCREEN_SPEC.island[0].toFixed(5)}, ${SCREEN_SPEC.island[2].toFixed(5)}) * size + 1.5;
  vec2 hi = vec2(${SCREEN_SPEC.island[1].toFixed(5)}, ${SCREEN_SPEC.island[3].toFixed(5)}) * size - 1.5;
  vec2 extent = (hi - lo) / 2.0;
  vec2 q = abs(uv * size - (lo + hi) / 2.0) - vec2(extent.x - extent.y, 0.0);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - extent.y;
  float w = fwidth(d);
  return 1.0 - smoothstep(-w, w, d);
}
`

const BAR_GLSL = `
float barOf(vec2 uv, float grow) {
  vec2 size = vec2(402.0, 874.0);
  vec2 lo = vec2(${SCREEN_SPEC.bar[2].toFixed(5)}, ${SCREEN_SPEC.bar[0].toFixed(5)}) * size - grow;
  vec2 hi = vec2(${SCREEN_SPEC.bar[3].toFixed(5)}, ${SCREEN_SPEC.bar[1].toFixed(5)}) * size + grow;
  vec2 extent = (hi - lo) / 2.0;
  vec2 q = abs(uv * size - (lo + hi) / 2.0) - vec2(extent.x - extent.y, 0.0);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - extent.y;
  float w = fwidth(d);
  return 1.0 - smoothstep(-w, w, d);
}
`

const SCREEN_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

function patchPhoneMaterial(mat: THREE.Material, useTone: boolean) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${NEUTRAL_TONE_GLSL}\nvoid main() {`)
      .replace(
        '#include <colorspace_fragment>',
        `#include <colorspace_fragment>\n${
          useTone ? 'gl_FragColor.rgb = neutralTone(gl_FragColor.rgb);' : ''
        }\ngl_FragColor = sRGBTransferOETF(gl_FragColor);`
      )
  }
  mat.customProgramCacheKey = () => `phone-${useTone}`
}

function patchGlassCutout(glassMat: THREE.Material, glassMesh: THREE.Mesh, displayMesh: THREE.Mesh) {
  const rel = glassMesh.matrixWorld.clone().invert().multiply(displayMesh.matrixWorld)
  const box = new THREE.Box3()
    .setFromBufferAttribute(displayMesh.geometry.attributes.position as THREE.BufferAttribute)
    .clone()
    .applyMatrix4(rel)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const [a0, a1, a2] = [0, 1, 2].sort((i, j) => size.getComponent(j) - size.getComponent(i))
  const compChar = (idx: number) => 'xyz'[idx]!
  const glassBox = new THREE.Box3().setFromBufferAttribute(
    glassMesh.geometry.attributes.position as THREE.BufferAttribute
  )
  const frontSign = center.getComponent(a2!) > glassBox.getCenter(new THREE.Vector3()).getComponent(a2!) ? 1 : -1
  const w = size.getComponent(a1!)
  const h = size.getComponent(a0!)
  const extraUniforms = {
    screenMid: { value: new THREE.Vector2(center.getComponent(a1!), center.getComponent(a0!)) },
    screenHalf: { value: new THREE.Vector2(w / 2 - 0.004 * w, h / 2 - 0.004 * w) },
    screenRound: { value: 0.14 * w },
    frontAt: { value: glassBox.getCenter(new THREE.Vector3()).getComponent(a2!) },
  }
  const prevCompile = glassMat.onBeforeCompile
  glassMat.onBeforeCompile = (shader, r) => {
    prevCompile.call(glassMat, shader, r)
    Object.assign(shader.uniforms, extraUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vFace;\nvoid main() {')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvFace = vec3(position.${compChar(a1!)}, position.${compChar(
          a0!
        )}, position.${compChar(a2!)});`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `varying vec3 vFace;
uniform vec2 screenMid;
uniform vec2 screenHalf;
uniform float screenRound;
uniform float frontAt;
float rounded(vec2 p, vec2 half_, float r) {
  vec2 q = abs(p) - (half_ - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {`
      )
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
if (${frontSign.toFixed(1)} * (vFace.z - frontAt) > 0.0) {
  float open = rounded(vFace.xy - screenMid, screenHalf, screenRound);
  float w = fwidth(open);
  float clear = 1.0 - smoothstep(-w, w, open);
  diffuseColor.a = mix(1.0, diffuseColor.a, clear);
}`
      )
  }
  glassMat.customProgramCacheKey = () => 'phone-glass'
}

function projectDisplayUvs(geo: THREE.BufferGeometry) {
  const out = geo.clone()
  out.computeBoundingBox()
  const { min, max } = out.boundingBox!
  const span = [max.x - min.x, max.y - min.y, max.z - min.z] as const
  const org = [min.x, min.y, min.z] as const
  const [a0, a1] = [0, 1, 2].sort((i, j) => span[j]! - span[i]!)
  const pos = out.attributes.position as THREE.BufferAttribute
  const uvs = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)] as const
    uvs[2 * i] = (p[a1!]! - org[a1!]!) / span[a1!]!
    uvs[2 * i + 1] = 1 - (p[a0!]! - org[a0!]!) / span[a0!]!
  }
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return out
}

const tmpVec = new THREE.Vector3()

function screenBoundsOfBoxes(
  boxes: THREE.Box3[],
  cam: THREE.PerspectiveCamera,
  w: number,
  h: number,
  pad: number
) {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const b of boxes) {
    if (b.isEmpty()) continue
    for (let i = 0; i < 8; i++) {
      tmpVec.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)
      tmpVec.applyMatrix4(cam.matrixWorldInverse)
      if (tmpVec.z >= 0) return { x: 0, y: 0, width: w, height: h }
      tmpVec.applyMatrix4(cam.projectionMatrix)
      const [px, py] = [((tmpVec.x + 1) / 2) * w, ((tmpVec.y + 1) / 2) * h]
      minX = Math.min(minX, px)
      minY = Math.min(minY, py)
      maxX = Math.max(maxX, px)
      maxY = Math.max(maxY, py)
    }
  }
  if (minX > maxX) return { x: 0, y: 0, width: 0, height: 0 }
  const x0 = Math.max(0, Math.floor(minX - pad))
  const y0 = Math.max(0, Math.floor(minY - pad))
  const x1 = Math.min(w, Math.ceil(maxX + pad))
  const y1 = Math.min(h, Math.ceil(maxY + pad))
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) }
}

const unionScissor = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
) => {
  if (!a.width || !a.height) return b
  if (!b.width || !b.height) return a
  const x0 = Math.min(a.x, b.x)
  const y0 = Math.min(a.y, b.y)
  const x1 = Math.max(a.x + a.width, b.x + b.width)
  const y1 = Math.max(a.y + a.height, b.y + b.height)
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

export interface PhonesRenderPose {
  distance: number
  sheet: number
  phones: Array<{ x: number; y: number; z: number; turn: number; tilt: number; lean: number }>
}

export function createPhonesRenderer(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera((DEVICES_SPEC.fov * 180) / Math.PI, 1, 0.05, 40)
  const groups: THREE.Group[] = []
  let sheetMat: THREE.ShaderMaterial | null = null
  const disposables: Array<{ dispose: () => void }> = []
  const status = { asked: false, ready: false, gone: false }
  const samples = Math.min(4, renderer.capabilities.maxSamples)
  let mainRt: THREE.WebGLRenderTarget | null = null
  let pmrem: THREE.PMREMGenerator | null = null
  let lastKey = ''
  let lastScissor: { x: number; y: number; width: number; height: number } | null = null
  const boxes = [new THREE.Box3(), new THREE.Box3(), new THREE.Box3()]
  let warmupRt: THREE.WebGLRenderTarget | null = null
  const textures: THREE.Texture[] = []

  const buildPhones = (
    [gltf, editorTex, libTex, loopA, loopB]: [
      { scene: THREE.Group },
      THREE.Texture,
      THREE.Texture,
      THREE.Texture,
      THREE.Texture,
    ]
  ) => {
    const model = gltf.scene
    const modelSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3())
    model.scale.setScalar(DEVICES_SPEC.phone / modelSize.y)
    model.updateMatrixWorld(true)

    const findByMat = (name: string): THREE.Mesh | null => {
      let found: THREE.Mesh | null = null
      model.traverse((obj) => {
        const m = obj as THREE.Mesh
        if (m.isMesh && (m.material as THREE.Material).name === name) found = m
      })
      return found
    }

    const glassMesh = findByMat('Glass')
    const displayMesh = findByMat('Display')
    const matCache = new Map<THREE.Material, THREE.Material>()

    model.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (!m.isMesh) return
      const orig = m.material as THREE.Material
      if (orig.name === 'Display') return
      if (!matCache.has(orig)) {
        const copy = orig.clone()
        if (copy.name === 'Glass') copy.opacity = GLASS_OPACITY
        if (copy.name in ENV_INTENSITY) {
          Object.assign(copy, {
            envMap: scene.environment,
            envMapIntensity: ENV_INTENSITY[copy.name],
          })
        }
        patchPhoneMaterial(copy, true)
        if (copy.name === 'Glass' && glassMesh && displayMesh) {
          patchGlassCutout(copy, glassMesh, displayMesh)
        }
        matCache.set(orig, copy)
        disposables.push(copy)
      }
      m.material = matCache.get(orig)!
    })

    sheetMat = new THREE.ShaderMaterial({
      uniforms: { base: { value: editorTex }, sheet: { value: libTex }, rise: { value: 0 } },
      vertexShader: SCREEN_VERT,
      fragmentShader: `
      uniform sampler2D base;
      uniform sampler2D sheet;
      uniform float rise;
      varying vec2 vUv;
      ${BAR_GLSL}
      ${ISLAND_GLSL}
      void main() {
        float top = ${SCREEN_SPEC.sheet.toFixed(5)};
        float edge = mix(1.0, top, rise);
        vec2 at = vec2(vUv.x, vUv.y - edge + top);
        vec2 p = at * vec2(402.0, 874.0);
        float r = ${SCREEN_SPEC.round.toFixed(1)};
        vec2 inner = vec2(clamp(p.x, r, 402.0 - r), max(p.y, top * 874.0 + r));
        float d = length(p - inner) - r;
        float w = max(fwidth(d), 1e-3);
        float riding = clamp((edge - top) * 874.0 / 8.0, 0.0, 1.0);
        vec4 own = mix(texture2D(sheet, at), texture2D(sheet, vec2(0.01, 0.6)), barOf(at, 6.0) * riding);
        vec4 c = mix(texture2D(base, vUv), own, 1.0 - smoothstep(-w, w, d));
        c = mix(c, mix(texture2D(base, vUv), texture2D(sheet, vUv), rise), barOf(vUv, 0.0));
        gl_FragColor = sRGBTransferOETF(vec4(c.rgb * (1.0 - islandOf(vUv)), 1.0));
      }`,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    disposables.push(sheetMat)

    const flatScreenMat = (tex: THREE.Texture) =>
      new THREE.ShaderMaterial({
        uniforms: { map: { value: tex } },
        vertexShader: SCREEN_VERT,
        fragmentShader: `
        uniform sampler2D map;
        varying vec2 vUv;
        ${ISLAND_GLSL}
        void main() {
          gl_FragColor = sRGBTransferOETF(vec4(texture2D(map, vUv).rgb * (1.0 - islandOf(vUv)), 1.0));
        }`,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })

    for (const screenTex of [null, loopA, loopB]) {
      const clone = model.clone(true)
      clone.traverse((obj) => {
        const m = obj as THREE.Mesh
        if (m.isMesh && (m.material as THREE.Material).name === 'Display') {
          m.geometry = projectDisplayUvs(m.geometry)
          disposables.push(m.geometry)
          m.material = screenTex ? flatScreenMat(screenTex) : sheetMat!
          if (screenTex) disposables.push(m.material)
        }
      })
      const g = new THREE.Group()
      g.add(clone)
      scene.add(g)
      groups.push(g)
    }
  }

  const getWarmupRt = () => {
    warmupRt ??= new THREE.WebGLRenderTarget(4, 4, { samples })
    if (!disposables.includes(warmupRt)) disposables.push(warmupRt)
    cam.aspect = 1
    cam.position.set(0, 0, 8.8)
    cam.updateProjectionMatrix()
    for (const g of groups) g.position.set(0, 0, 0)
    return warmupRt
  }

  const tasks: Array<() => unknown> = [
    () => {
      pmrem = new THREE.PMREMGenerator(renderer)
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    },
    () => {
      const imgLoader = new THREE.ImageBitmapLoader()
      const loadTex = (name: string) =>
        imgLoader.loadAsync(`${DEVICES_BASE}${name}.webp`).then((bmp) => {
          const tex = new THREE.Texture(bmp)
          tex.flipY = false
          tex.colorSpace = THREE.SRGBColorSpace
          tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
          tex.needsUpdate = true
          disposables.push(tex, { dispose: () => bmp.close() })
          textures.push(tex)
          return tex
        })

      return Promise.all([
        new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${DEVICES_BASE}iphone.glb`),
        loadTex('screen-editor'),
        loadTex('screen-library'),
        loadTex('screen-loop-a'),
        loadTex('screen-loop-b'),
      ]).then((res) => {
        if (!status.gone) buildPhones(res as Parameters<typeof buildPhones>[0])
      })
    },
    async () => {
      const prev = renderer.getRenderTarget()
      renderer.setRenderTarget(getWarmupRt())
      const p = renderer.compileAsync(scene, cam)
      renderer.setRenderTarget(prev)
      await p
    },
    ...[0, 1, 2, 3].map((idx) => () => {
      const tex = textures[idx]
      if (tex) renderer.initTexture(tex)
    }),
    () => {
      const prev = renderer.getRenderTarget()
      renderer.setRenderTarget(getWarmupRt())
      renderer.render(scene, cam)
      renderer.setRenderTarget(prev)
    },
  ]

  const reserve = (target: { width: number; height: number }) => {
    if (!mainRt || mainRt.width !== target.width || mainRt.height !== target.height) {
      mainRt?.dispose()
      mainRt = new THREE.WebGLRenderTarget(target.width, target.height, {
        samples,
        resolveDepthBuffer: false,
      })
      renderer.initRenderTarget(mainRt)
      lastKey = ''
      lastScissor = null
    }
  }

  let begun = 0
  let chain = Promise.resolve()
  const step = () => {
    if (begun < tasks.length) {
      const fn = tasks[begun++]!
      chain = chain.then(async () => {
        if (!status.gone) await fn()
      })
      if (begun === tasks.length) {
        chain = chain
          .then(() => {
            status.ready = !status.gone
          })
          .catch((err) => console.warn('The phones could not be loaded', err))
      }
    }
    return chain.then(() => undefined)
  }

  return {
    get ready() {
      return status.ready
    },
    get box() {
      return lastScissor
    },
    steps: tasks.length,
    get begun() {
      return begun
    },
    step,
    load() {
      status.asked = true
      while (begun < tasks.length) step()
    },
    reserve,
    draw(rtSize: { width: number; height: number }, view: { width: number; height: number }, pose: PhonesRenderPose) {
      reserve(rtSize)
      const sig = JSON.stringify([rtSize.width, rtSize.height, view.width, view.height, pose])
      if (sig === lastKey) return mainRt!.texture
      lastKey = sig

      cam.aspect = view.width / view.height
      cam.position.set(0, 0, pose.distance)
      cam.updateProjectionMatrix()

      for (const [idx, p] of pose.phones.entries()) {
        const g = groups[idx]!
        g.position.set(p.x, p.y, p.z)
        g.rotation.set(p.tilt, p.turn, -p.lean, 'YZX')
      }
      if (sheetMat) sheetMat.uniforms.rise!.value = pose.sheet
      scene.updateMatrixWorld()
      cam.updateMatrixWorld()
      for (const [idx, g] of groups.entries()) boxes[idx]!.setFromObject(g)

      const curScissor = screenBoundsOfBoxes(boxes, cam, rtSize.width, rtSize.height, 4)
      const dirty = lastScissor ? unionScissor(lastScissor, curScissor) : { x: 0, y: 0, width: rtSize.width, height: rtSize.height }
      lastScissor = curScissor

      mainRt!.scissor.set(dirty.x, dirty.y, dirty.width, dirty.height)
      mainRt!.scissorTest = true
      renderer.setRenderTarget(mainRt)
      renderer.clear()
      renderer.render(scene, cam)
      return mainRt!.texture
    },
    dispose() {
      status.gone = true
      let dfgTex: THREE.Texture | undefined
      scene.traverse((obj) => {
        const mats = (obj as THREE.Mesh).material ? [(obj as THREE.Mesh).material].flat() : []
        for (const m of mats) {
          dfgTex ??= (renderer.properties.get(m) as { uniforms?: { dfgLUT?: { value?: THREE.Texture } } })?.uniforms?.dfgLUT?.value
        }
      })
      dfgTex?.dispose()
      mainRt?.dispose()
      pmrem?.dispose()
      scene.environment?.dispose()
      for (const d of disposables) d.dispose()
    },
  }
}
