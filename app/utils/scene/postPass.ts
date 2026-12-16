import * as THREE from 'three'
import type { DistortionUniforms } from '~/utils/story/distortion'
import { createMaskPass } from './maskPass'
import { WAKE_FORCE_CAP } from './wakePass'

const EMPTY_TEX = new THREE.Texture()

export const DISPERSION = {
  lens: 0.2,
  spread: 0.42,
  nearSmear: 0.24,
  nearSplit: 0.22,
  edge: 0.2,
  farSmear: 0.028,
  farSplit: 0.03,
  wakeShift: 0.011,
  wakeRays: 0.03,
  wakeMost: 0.035,
  wakeGlint: 0.035,
  noseSplit: 0.25,
  noseApart: 20,
  noseRound: 0.08,
}

const FULL_TAPS = 16
const HALF_RANGE: [number, number] = [4, 8]
const WARP_RAYS = 0.3

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const FRAG = `
precision highp float;
uniform sampler2D sheets;
uniform sampler2D mask;
uniform vec2 cell;
uniform sampler2D wake;
uniform float stirred;
uniform vec2 nose;
uniform vec2 size;
uniform vec2 centre;
uniform vec2 ring;
uniform float appear;
uniform float prism;
uniform float edges;
uniform vec3 dFlare;
uniform vec3 dPrism;
uniform vec3 dBend;
uniform vec3 dTunnel;
uniform vec2 warp;
uniform vec3 paper;
uniform sampler2D halfRays;
uniform float halfOn;
uniform vec4 dim;
uniform float pixel;
varying vec2 vUv;

vec4 tap(vec2 p) {
  vec2 uv = p / size;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  return texture2D(sheets, uv);
}

vec3 spectrum(float t) {
  vec3 c = clamp(abs(mod(t * 4.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return mix(vec3(1.0), c, 0.85);
}

float ease(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * (3.0 - 2.0 * x);
}

bool bare(vec2 p, vec2 dir, float reach) {
  float span = reach + 4.0;
  float steps = max(1.0, ceil(span / 32.0));
  if (steps + 1.0 > 9.0) return false;
  for (int k = 0; k < 9; k++) {
    if (float(k) > steps) break;
    if (texture2D(mask, (p + dir * span * (float(k) / steps - 0.5)) * cell).r > 0.0) return false;
  }
  return true;
}

vec4 rays(vec2 p, vec2 dir, float reach, out vec3 cover) {
  vec3 colour = vec3(0.0);
  cover = vec3(0.0);
  if (reach < 0.75 * pixel) {
    vec4 c = tap(p);
    cover = vec3(c.a);
    return c;
  }
  if (bare(p, dir, reach)) return vec4(0.0);
  vec3 weights = vec3(0.0);
#ifdef HALF
  uvec2 h = uvec2(gl_FragCoord.xy) * uvec2(1597334677u, 3812015801u);
  float grain = float((h.x ^ h.y) * 1597334677u) / 4294967296.0;
  const int most = 32;
  float apart = 1.5;
#else
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  const int most = ${FULL_TAPS};
  float apart = 3.0;
#endif
  float taps = clamp(ceil(reach / (apart * pixel)), 4.0, float(most));
  for (int i = 0; i < most; i++) {
    if (float(i) >= taps) break;
    float t = (float(i) + grain) / taps;
    vec4 c = tap(p + dir * reach * (t - 0.5));
    vec3 k = spectrum(t);
    colour += c.rgb * k;
    cover += c.a * k;
    weights += k;
  }
  cover /= weights;
  return vec4(colour / weights, 1.0);
}

void main() {
  vec2 q = vUv;
  float aspect = size.x / size.y;
  float rayed = 0.0;
  float warped = 0.0;
  if (warp.x > 0.0 || warp.y != 1.0) {
    vec2 b = (q - 0.5) * vec2(aspect, 1.0);
    float r = length(b);
    float kr = warp.x * r;
    float len = r / sqrt(1.0 + kr * kr) / warp.y;
    rayed = kr * kr / (1.0 + kr * kr);
    warped = len;
    q = 0.5 + (r > 0.0 ? b / r * len : vec2(0.0)) / vec2(aspect, 1.0);
  }
  vec2 m = q - 0.5;
  float corner = (aspect * aspect + 1.0) / 4.0;
  float lane = 0.0;
  if (dFlare.x > 0.0) {
    lane = ease((abs(2.0 * q.x - 1.0) - (1.0 - dFlare.y)) / max(dFlare.y, 1e-4));
    q.y = 0.5 + (q.y - 0.5) / (1.0 + dFlare.x * lane);
  }
  if (dBend.x > 0.0) {
    vec2 b = q - 0.5;
    vec2 s = vec2(b.x * aspect, b.y);
    q = 0.5 + b * (1.0 + dBend.x * dot(s, s)) / (1.0 + dBend.x * corner);
  }
  if (dTunnel.x > 0.0) {
    vec2 b = q - 0.5;
    vec2 s = vec2(b.x * aspect, b.y);
    float inner = min(aspect, 1.0) * min(aspect, 1.0) / 4.0;
    float back = 1.0 + dTunnel.x * corner;
    q = 0.5 + b * (back / sqrt(1.0 + (back * back - 1.0) / inner * dot(s, s)));
  }
  float rim = max(abs(2.0 * m.x), abs(2.0 * m.y));
  float outward = size.x * (
    dPrism.z * ease((rim - (1.0 - dPrism.y)) / max(dPrism.y, 1e-4)) +
    dBend.z * ease((rim - (1.0 - dBend.y)) / max(dBend.y, 1e-4)) +
    dTunnel.z * ease((rim - (1.0 - dTunnel.y)) / max(dTunnel.y, 1e-4))
  );
  float across = size.x * dFlare.z * lane;
  outward += size.y * ${WARP_RAYS.toFixed(3)} * rayed * warped;

  vec2 p = q * size;
  vec2 c = p - centre;
  float dist = length(c);
  vec2 dir = dist > 0.0 ? c / dist : vec2(0.0);
  float shorter = min(size.x, size.y);

  float far0 = dist / shorter;
  float pull = ${DISPERSION.lens.toFixed(3)} * appear * exp(-far0 * far0 / ${(2 * DISPERSION.spread ** 2).toFixed(4)});
  vec2 flow = vec2(0.0);
  float curl = 0.0;
  if (stirred > 0.5) {
    vec4 w = texture2D(wake, vUv);
    flow = w.xy;
    curl = w.z;
  }
  float speed = length(flow);
  vec2 seenAt = c * (1.0 - pull) - flow * ${DISPERSION.wakeShift.toFixed(4)} * pixel;
  float d = length(seenAt);

  float x = (d - ring.x) / ring.y;
  float near = prism * exp(-pow((x + 1.0) / 0.6, 2.0));
  vec2 e = abs(2.0 * vUv - 1.0);
  float far = edges * ease((max(e.x, e.y) - ${(1 - DISPERSION.edge).toFixed(3)}) / ${DISPERSION.edge.toFixed(3)});
  float reach =
    ring.y * near * ${(DISPERSION.nearSmear + DISPERSION.nearSplit).toFixed(3)} +
    shorter * far * ${(DISPERSION.farSmear + DISPERSION.farSplit).toFixed(3)};
  vec2 stretch = dir * (reach + outward) + vec2(0.0, m.y < 0.0 ? -across : across);
  if (speed > 1.0) {
    vec2 way = flow / speed;
    float drawn = min(speed * ${DISPERSION.wakeRays.toFixed(4)}, shorter / pixel * ${DISPERSION.wakeMost.toFixed(4)}) * pixel;
    stretch += (dot(way, dir) < 0.0 ? -way : way) * drawn;
  }
  float drawnOut = length(stretch);
  vec2 way = drawnOut > 0.0 ? stretch / drawnOut : dir;
  float light = appear * exp(-pow(d / max(0.8 * (ring.x - ring.y), 1.0), 2.0));
#ifdef HALF
  if (drawnOut < ${(HALF_RANGE[0] / 2).toFixed(1)} * pixel) {
    gl_FragColor = vec4(paper, 1.0);
    return;
  }
  vec3 cover;
  vec4 seen = rays(centre + seenAt, way, drawnOut, cover);
  gl_FragColor = vec4(paper * (1.0 - cover) + mix(seen.rgb, cover, light), 1.0);
#else
  float drawnFar = halfOn * smoothstep(${HALF_RANGE[0].toFixed(1)} * pixel, ${HALF_RANGE[1].toFixed(1)} * pixel, drawnOut);
  vec3 colour = vec3(0.0);
  if (drawnFar < 1.0) {
    vec3 cover;
    vec4 seen = rays(centre + seenAt, way, drawnOut, cover);
    colour = paper * (1.0 - cover) + mix(seen.rgb, cover, light);
  }
  if (drawnFar > 0.0) colour = mix(colour, texture2D(halfRays, vUv).rgb, drawnFar);
  colour *= 1.0 + ${DISPERSION.wakeGlint.toFixed(4)} * clamp(curl / 500.0, -1.0, 1.0);
  if (speed > 1.0) {
    vec2 apart = flow / speed * ${DISPERSION.noseApart.toFixed(1)} * pixel / size;
    vec3 parted = vec3(length(texture2D(wake, vUv + apart).xy), speed, length(texture2D(wake, vUv - apart).xy));
    vec2 round = (vUv * size - nose) / (${DISPERSION.noseRound.toFixed(3)} * shorter);
    colour +=
      ${DISPERSION.noseSplit.toFixed(3)} * exp(-dot(round, round)) * (parted - dot(parted, vec3(1.0 / 3.0))) / ${WAKE_FORCE_CAP.toFixed(1)};
  }

  colour = mix(colour, dim.rgb, dim.a);
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 17.0, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(colour + (noise - 0.5) / 255.0, 1.0);
#endif
}
`

const OVER_FRAG = `
uniform sampler2D seen;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(seen, vUv);
}
`

export interface PostFrameUniforms {
  width: number
  height: number
  R: number
  a: number
  appear: number
  prism: number
  edges: number
  pixel: number
  distort?: DistortionUniforms
  warp?: { k: number; z: number }
  dim?: [number, number, number, number]
  centre?: [number, number]
}

export function isPostNoop(u: PostFrameUniforms, wakeTex: THREE.Texture | null): boolean {
  return (
    !wakeTex &&
    u.appear <= 0 &&
    u.prism <= 0 &&
    u.edges <= 0 &&
    (u.warp?.k ?? 0) <= 0 &&
    (u.warp?.z ?? 1) === 1 &&
    (u.dim?.[3] ?? 0) <= 0 &&
    Object.values(u.distort ?? {}).every(([a, , c]) => a <= 0 && c <= 0)
  )
}

export function createPostPass() {
  const uniforms = {
    sheets: { value: EMPTY_TEX },
    mask: { value: EMPTY_TEX },
    cell: { value: new THREE.Vector2(1, 1) },
    wake: { value: EMPTY_TEX },
    stirred: { value: 0 },
    nose: { value: new THREE.Vector2() },
    size: { value: new THREE.Vector2(1, 1) },
    centre: { value: new THREE.Vector2() },
    ring: { value: new THREE.Vector2(150, 55) },
    appear: { value: 0 },
    prism: { value: 0 },
    edges: { value: 1 },
    dFlare: { value: new THREE.Vector3() },
    dPrism: { value: new THREE.Vector3() },
    dBend: { value: new THREE.Vector3() },
    dTunnel: { value: new THREE.Vector3() },
    warp: { value: new THREE.Vector2(0, 1) },
    paper: { value: new THREE.Vector3(245 / 255, 245 / 255, 247 / 255) },
    dim: { value: new THREE.Vector4(0, 0, 0, 0) },
    halfRays: { value: EMPTY_TEX },
    halfOn: { value: 0 },
    pixel: { value: 1 },
  }

  const makeMat = (defines: Record<string, number>) =>
    new THREE.ShaderMaterial({
      uniforms,
      defines,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    })

  const fullMat = makeMat({})
  const halfMat = makeMat({ HALF: 1 })
  const overMat = new THREE.ShaderMaterial({
    uniforms: { seen: { value: EMPTY_TEX } },
    vertexShader: VERT,
    fragmentShader: OVER_FRAG,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  })

  let halfRt: THREE.WebGLRenderTarget | null = null
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fullMat)
  quad.frustumCulled = false
  const scene = new THREE.Scene()
  scene.add(quad)
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const maskPass = createMaskPass()
  const groundColor = uniforms.paper.value

  const clearGround = (renderer: THREE.WebGLRenderer) => {
    renderer.setRenderTarget(null)
    const colorBuf = renderer.state.buffers.color
    colorBuf.setClear(groundColor.x, groundColor.y, groundColor.z, 1, true)
    renderer.clear()
    colorBuf.setClear(0, 0, 0, 0, true)
  }

  return {
    ground: clearGround,
    over(
      renderer: THREE.WebGLRenderer,
      seenTex: THREE.Texture,
      scissor: { x: number; y: number; width: number; height: number } | null
    ) {
      clearGround(renderer)
      overMat.uniforms.seen!.value = seenTex
      quad.material = overMat
      const dpr = renderer.getPixelRatio()
      if (scissor) {
        renderer.setScissor(scissor.x / dpr, scissor.y / dpr, scissor.width / dpr, scissor.height / dpr)
        renderer.setScissorTest(true)
      }
      renderer.render(scene, cam)
      renderer.setScissorTest(false)
      quad.material = fullMat
    },
    draw(
      renderer: THREE.WebGLRenderer,
      sheetsTex: THREE.Texture,
      opts: PostFrameUniforms,
      wakeTex: THREE.Texture | null,
      nosePx: [number, number]
    ) {
      const mRt = maskPass.of(renderer, sheetsTex, opts.width, opts.height)
      uniforms.mask.value = mRt.texture
      uniforms.cell.value.set(1 / (mRt.width * 32), 1 / (mRt.height * 32))
      uniforms.sheets.value = sheetsTex
      uniforms.wake.value = wakeTex ?? EMPTY_TEX
      uniforms.stirred.value = +!!wakeTex
      uniforms.nose.value.set(...nosePx)
      uniforms.size.value.set(opts.width, opts.height)
      uniforms.centre.value.set(...(opts.centre ?? [opts.width / 2, opts.height / 2]))
      uniforms.ring.value.set(opts.R, opts.a)
      uniforms.pixel.value = opts.pixel
      uniforms.appear.value = opts.appear
      uniforms.prism.value = opts.prism
      uniforms.edges.value = opts.edges

      const d = opts.distort
      uniforms.dFlare.value.set(...(d?.flare ?? [0, 0, 0]))
      uniforms.dPrism.value.set(...(d?.prism ?? [0, 0, 0]))
      uniforms.dBend.value.set(...(d?.bend ?? [0, 0, 0]))
      uniforms.dTunnel.value.set(...(d?.tunnel ?? [0, 0, 0]))
      uniforms.warp.value.set(opts.warp?.k ?? 0, opts.warp?.z ?? 1)
      uniforms.dim.value.set(...(opts.dim ?? [0, 0, 0, 0]))

      const useHalf =
        opts.prism > 0 ||
        opts.edges > 0 ||
        (opts.warp?.k ?? 0) > 0 ||
        !!wakeTex ||
        Object.values(d ?? {}).some(([a, , c]) => a > 0 && c > 0)
      uniforms.halfOn.value = +!!useHalf

      if (useHalf) {
        const [hw, hh] = [Math.ceil(opts.width / 2), Math.ceil(opts.height / 2)]
        if (!halfRt || halfRt.width !== hw || halfRt.height !== hh) {
          halfRt?.dispose()
          halfRt = new THREE.WebGLRenderTarget(hw, hh, { type: THREE.HalfFloatType, depthBuffer: false })
        }
        quad.material = halfMat
        renderer.setRenderTarget(halfRt)
        renderer.render(scene, cam)
        uniforms.halfRays.value = halfRt.texture
      }

      quad.material = fullMat
      renderer.setRenderTarget(null)
      renderer.render(scene, cam)
    },
    dispose() {
      maskPass.dispose()
      halfRt?.dispose()
      quad.geometry.dispose()
      fullMat.dispose()
      halfMat.dispose()
      overMat.dispose()
    },
  }
}
