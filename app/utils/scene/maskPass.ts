import * as THREE from 'three'

const STRIDE_1 = 4
const EMPTY_TEX = new THREE.Texture()

const VERT = `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const frag = (step: number, channel: 'a' | 'r') => `
precision highp float;
uniform sampler2D from;
uniform vec2 texel;
void main() {
  vec2 base = floor(gl_FragCoord.xy) * ${step}.0;
  float any = 0.0;
  for (int j = 0; j < ${step / 2}; j++) {
    for (int i = 0; i < ${step / 2}; i++) {
      any = max(any, texture2D(from, (base + vec2(float(i), float(j)) * 2.0 + 1.0) * texel).${channel});
    }
  }
  gl_FragColor = vec4(any > 0.0 ? 1.0 : 0.0);
}
`

export function createMaskPass() {
  const makeMat = (step: number, ch: 'a' | 'r') =>
    new THREE.ShaderMaterial({
      uniforms: {
        from: { value: EMPTY_TEX },
        texel: { value: new THREE.Vector2() },
      },
      vertexShader: VERT,
      fragmentShader: frag(step, ch),
      depthTest: false,
      depthWrite: false,
    })

  const mat1 = makeMat(STRIDE_1, 'a')
  const mat2 = makeMat(32 / STRIDE_1, 'r')
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat1)
  mesh.frustumCulled = false
  const scene = new THREE.Scene()
  scene.add(mesh)
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  let rt1: THREE.WebGLRenderTarget | null = null
  let rt2: THREE.WebGLRenderTarget | null = null

  const ensureRt = (cur: THREE.WebGLRenderTarget | null, w: number, h: number) => {
    if (cur && cur.width === w && cur.height === h) return cur
    cur?.dispose()
    return new THREE.WebGLRenderTarget(w, h, { depthBuffer: false })
  }

  return {
    of(renderer: THREE.WebGLRenderer, src: THREE.Texture, w: number, h: number) {
      rt1 = ensureRt(rt1, Math.ceil(w / STRIDE_1), Math.ceil(h / STRIDE_1))
      rt2 = ensureRt(rt2, Math.ceil(rt1.width / (32 / STRIDE_1)), Math.ceil(rt1.height / (32 / STRIDE_1)))

      mesh.material = mat1
      mat1.uniforms.from!.value = src
      mat1.uniforms.texel!.value.set(1 / w, 1 / h)
      renderer.setRenderTarget(rt1)
      renderer.render(scene, cam)

      mesh.material = mat2
      mat2.uniforms.from!.value = rt1.texture
      mat2.uniforms.texel!.value.set(1 / rt1.width, 1 / rt1.height)
      renderer.setRenderTarget(rt2)
      renderer.render(scene, cam)

      return rt2
    },
    dispose() {
      rt1?.dispose()
      rt2?.dispose()
      mesh.geometry.dispose()
      mat1.dispose()
      mat2.dispose()
    },
  }
}
