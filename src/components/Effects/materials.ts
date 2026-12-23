import { AddEquation, CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type IUniform, type ShaderMaterialParameters } from 'three'
import { InstancedBufferGeometry, BufferAttribute, IcosahedronGeometry, type BufferGeometry } from 'three'

/** Light-emitting material. Output is premultiplied: alpha 0 adds, alpha 1 covers. */
export function glowMaterial(params: ShaderMaterialParameters & { uniforms: Record<string, IUniform> }) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    ...params,
  })
}

function instanced(build: (g: InstancedBufferGeometry) => void) {
  const g = new InstancedBufferGeometry()
  build(g)
  g.instanceCount = 0
  return g
}

const QUAD = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1])
const QUAD_INDEX = [0, 1, 2, 0, 2, 3]

export const quadGeometry = () =>
  instanced((g) => {
    g.setAttribute('position', new BufferAttribute(new Float32Array(12), 3))
    g.setAttribute('corner', new BufferAttribute(QUAD, 2))
    g.setIndex(QUAD_INDEX)
  })

export const stripGeometry = (segments: number) =>
  instanced((g) => {
    const strip = new Float32Array((segments + 1) * 4)
    const index: number[] = []
    for (let i = 0; i <= segments; i++) {
      strip.set([i / segments, -1, i / segments, 1], i * 4)
      if (i < segments) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array((segments + 1) * 6), 3))
    g.setAttribute('strip', new BufferAttribute(strip, 2))
    g.setIndex(index)
  })

export const ringGeometry = (segments: number) =>
  instanced((g) => {
    const pos = new Float32Array((segments + 1) * 6)
    const index: number[] = []
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      pos.set([a, 0, 0, a, 1, 0], i * 6)
      if (i < segments) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setIndex(index)
  })

export const rockGeometry = () =>
  instanced((g) => {
    const rock: BufferGeometry = new IcosahedronGeometry(1, 0)
    g.setAttribute('position', rock.getAttribute('position'))
  })

