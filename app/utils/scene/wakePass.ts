import * as THREE from 'three'
import type { PointerSample } from '~/utils/story/heroSim'

const WAKE_MAX_SIDE = 160
export const WAKE_FORCE_CAP = 1700
const WAKE_MIN_SPEED = 12
const WAKE_DECAY = 0.35
const WAKE_IDLE_TTL = WAKE_DECAY * 7
const WAKE_RADIUS = 0.05
const WAKE_TAKE_RATE = 22
const EMPTY_TEX = new THREE.Texture()

const wakeDims = (view: { width: number; height: number }) => {
  const m = Math.max(view.width, view.height)
  return {
    width: Math.max(1, Math.round((view.width / m) * WAKE_MAX_SIDE)),
    height: Math.max(1, Math.round((view.height / m) * WAKE_MAX_SIDE)),
  }
}

function createWakeTracker() {
  let prev: [number, number] | null = null
  let quietFor = Infinity

  return {
    feed(dt: number, ptr: PointerSample, view: { width: number; height: number }) {
      quietFor += dt
      if (!ptr.active) {
        prev = null
        return {
          from: [0, 0] as [number, number],
          to: [0, 0] as [number, number],
          force: [0, 0] as [number, number],
          live: quietFor < WAKE_IDLE_TTL,
        }
      }
      const pos: [number, number] = [ptr.x, view.height - ptr.y]
      const from = prev ?? pos
      prev = pos
      const speed = Math.hypot(ptr.vx, ptr.vy)
      if (speed < WAKE_MIN_SPEED) {
        return {
          from,
          to: pos,
          force: [0, 0] as [number, number],
          live: quietFor < WAKE_IDLE_TTL,
        }
      }
      quietFor = 0
      const k = Math.min(1, WAKE_FORCE_CAP / speed)
      return {
        from,
        to: pos,
        force: [ptr.vx * k, -ptr.vy * k] as [number, number],
        live: true,
      }
    },
  }
}

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const FRAG = `
precision highp float;
uniform sampler2D field;
uniform vec2 texel;
uniform vec2 frame;
uniform float dt;
uniform vec2 from;
uniform vec2 to;
uniform vec2 force;
uniform float radius;
uniform float take;
varying vec2 vUv;

vec2 at(vec2 uv) {
  return texture2D(field, uv).xy;
}

void main() {
  vec2 uv = vUv - at(vUv) * dt / frame;
  vec2 e = vec2(texel.x, 0.0);
  vec2 n = vec2(0.0, texel.y);
  vec2 c = at(uv);
  vec2 E = at(uv + e);
  vec2 W = at(uv - e);
  vec2 N = at(uv + n);
  vec2 S = at(uv - n);
  vec2 NE = at(uv + e + n);
  vec2 NW = at(uv - e + n);
  vec2 SE = at(uv + e - n);
  vec2 SW = at(uv - e - n);
  vec2 gathers = vec2(
    E.x - 2.0 * c.x + W.x + 0.25 * (NE.y - NW.y - SE.y + SW.y),
    N.y - 2.0 * c.y + S.y + 0.25 * (NE.x - NW.x - SE.x + SW.x)
  );
  c = (c + 0.2 * gathers) * exp(-dt / ${WAKE_DECAY.toFixed(3)});

  vec2 p = vUv * frame;
  vec2 stroke = to - from;
  float along = clamp(dot(p - from, stroke) / max(dot(stroke, stroke), 1e-6), 0.0, 1.0);
  float d = length(p - from - stroke * along);
  c += (force - c) * take * exp(-d * d / (radius * radius)) * step(1e-3, dot(force, force));

  gl_FragColor = vec4(c, (E.y - W.y) - (N.x - S.x), 1.0);
}
`

export function createWakePass(renderer: THREE.WebGLRenderer) {
  if (!(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))) {
    return null
  }

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      field: { value: EMPTY_TEX },
      texel: { value: new THREE.Vector2() },
      frame: { value: new THREE.Vector2() },
      dt: { value: 0 },
      from: { value: new THREE.Vector2() },
      to: { value: new THREE.Vector2() },
      force: { value: new THREE.Vector2() },
      radius: { value: 40 },
      take: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
  })

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
  mesh.frustumCulled = false
  const scene = new THREE.Scene()
  scene.add(mesh)
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const tracker = createWakeTracker()

  let rts: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null
  let live = false
  let nose: [number, number] = [0, 0]

  const alloc = (w: number, h: number) =>
    new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false })

  return {
    get live() {
      return live
    },
    get nose() {
      return nose
    },
    get texture() {
      return rts![0].texture
    },
    step(dt: number, pointer: PointerSample, view: { width: number; height: number }) {
      const dims = wakeDims(view)
      if (!rts || rts[0].width !== dims.width || rts[0].height !== dims.height) {
        rts?.forEach((rt) => rt.dispose())
        rts = [alloc(dims.width, dims.height), alloc(dims.width, dims.height)]
        for (const rt of rts) {
          renderer.setRenderTarget(rt)
          renderer.clear()
        }
      }

      const feed = tracker.feed(dt, pointer, view)
      live = feed.live
      if (pointer.active) nose = feed.to
      if (!live) return

      const u = mat.uniforms
      u.field!.value = rts[0].texture
      u.texel!.value.set(1 / dims.width, 1 / dims.height)
      u.frame!.value.set(view.width, view.height)
      u.dt!.value = dt
      u.from!.value.set(...feed.from)
      u.to!.value.set(...feed.to)
      u.force!.value.set(...feed.force)
      u.radius!.value = WAKE_RADIUS * Math.min(view.width, view.height)
      u.take!.value = 1 - Math.exp(-dt * WAKE_TAKE_RATE)

      renderer.setRenderTarget(rts[1])
      renderer.render(scene, cam)
      rts = [rts[1], rts[0]]
    },
    dispose() {
      rts?.forEach((rt) => rt.dispose())
      mesh.geometry.dispose()
      mat.dispose()
    },
  }
}
