import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, CylinderGeometry, IcosahedronGeometry, Vector3, type Mesh } from 'three'
import type { AbilityId } from '../../config'
import { shared } from '../../shaders/common'
import { blastFragment, blastVertex, trailFragment, trailVertex } from '../../shaders/Environment'
import { energy } from '../../systems/runtime'
import { glowMaterial } from './materials'

const TINT: Record<AbilityId, [Color, Color]> = {
  blue: [new Color(0.06, 0.4, 1.8), new Color(1.3, 2.1, 2.8)],
  red: [new Color(1.8, 0.05, 0.05), new Color(2.8, 1.4, 0.9)],
  purple: [new Color(0.7, 0.08, 2.0), new Color(2.5, 1.7, 3.2)],
}

/** The beam behind a launched ability and the explosion where it lands. */
export function Impact() {
  const beam = useRef<Mesh>(null)
  const outer = useRef<Mesh>(null)
  const inner = useRef<Mesh>(null)

  const rig = useMemo(() => {
    const color = { uColorA: { value: new Color() }, uHot: { value: new Color() } }
    const base = { uTime: shared.uTime, uNoise: shared.uNoise }
    const life = { uLife: { value: 0 } }
    const trail = { ...base, uColorA: { value: new Color() }, uHot: { value: new Color() }, uFrom: { value: new Vector3() }, uTo: { value: new Vector3() }, uWidthA: { value: 0.2 }, uWidthB: { value: 1 }, uStrength: { value: 0 } }
    const shell = (uInner: number) => glowMaterial({
      uniforms: { ...base, ...color, ...life, uInner: { value: uInner } }, vertexShader: blastVertex, fragmentShader: blastFragment,
    })
    return {
      color, life, trail,
      sphere: new IcosahedronGeometry(1, 12),
      tube: new CylinderGeometry(1, 1, 1, 28, 1, true),
      outer: shell(0.15),
      inner: shell(1.6),
      beam: glowMaterial({ uniforms: trail, vertexShader: trailVertex, fragmentShader: trailFragment }),
      last: 'purple' as AbilityId,
      end: new Vector3(),
    }
  }, [])
  useEffect(() => () => { for (const x of [rig.sphere, rig.tube, rig.outer, rig.inner, rig.beam]) x.dispose() }, [rig])

  useFrame(() => {
    const { projectile: p, blast: b } = energy
    if (p.kind) {
      rig.last = p.kind
      rig.end.copy(p.pos)
    }
    if (beam.current) {
      beam.current.visible = p.trail > 0.02
      const [a, hot] = TINT[rig.last]
      rig.trail.uColorA.value.copy(a)
      rig.trail.uHot.value.copy(hot)
      rig.trail.uFrom.value.copy(p.from)
      rig.trail.uTo.value.copy(rig.end)
      const width = rig.last === 'purple' ? 1 : 0.4
      rig.trail.uWidthA.value = 0.32 * width
      rig.trail.uWidthB.value = p.radius * 0.8 * (0.35 + 0.65 * p.trail)
      rig.trail.uStrength.value = p.trail
    }
    const alive = !!b.kind
    if (outer.current && inner.current) {
      outer.current.visible = inner.current.visible = alive
      if (alive) {
        const [a, hot] = TINT[b.kind!]
        rig.color.uColorA.value.copy(a)
        rig.color.uHot.value.copy(hot)
        rig.life.uLife.value = b.t
        const grow = 1 - Math.pow(1 - b.t, 4)
        // Blue doesn't explode; it folds in on itself.
        const size = b.kind === 'blue' ? b.size * (1 - 0.8 * Math.pow(b.t, 0.6)) : b.size * (0.1 + 0.9 * grow)
        for (const [mesh, k] of [[outer.current, 1], [inner.current, 0.55]] as const) {
          mesh.position.copy(b.pos)
          mesh.scale.setScalar(size * k)
        }
      }
    }
  })
  return (
    <>
      <mesh ref={beam} geometry={rig.tube} material={rig.beam} frustumCulled={false} renderOrder={3} visible={false} />
      <mesh ref={outer} geometry={rig.sphere} material={rig.outer} frustumCulled={false} renderOrder={2} visible={false} />
      <mesh ref={inner} geometry={rig.sphere} material={rig.inner} frustumCulled={false} renderOrder={2} visible={false} />
    </>
  )
}
