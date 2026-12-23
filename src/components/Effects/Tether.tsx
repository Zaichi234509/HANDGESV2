import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, Vector3, type Mesh } from 'three'
import { shared } from '../../shaders/common'
import { boltFragment, boltVertex } from '../../shaders/ParticleEffects'
import { useStore } from '../../state/store'
import { energy } from '../../systems/runtime'
import { QUALITY } from '../../utils/performance'
import { glowMaterial, stripGeometry } from './materials'

/** Violet arcs that jump between Blue and Red as they approach each other. */
export function Tether() {
  const mesh = useRef<Mesh>(null)
  const tier = useStore((s) => s.tier)
  const { geometry, material, uniforms } = useMemo(() => {
    const uniforms = {
      uTime: shared.uTime, uNoise: shared.uNoise,
      uT: { value: 0 }, uRadius: { value: 0.3 }, uCharge: { value: 1 }, uPresence: { value: 0 },
      uMode: { value: 2 }, uWidth: { value: 0.03 }, uRate: { value: 11 }, uEnd: { value: new Vector3() },
      uColorA: { value: new Color(0.7, 0.08, 1.7) }, uHot: { value: new Color(1.9, 1.5, 2.8) },
    }
    return { uniforms, geometry: stripGeometry(30), material: glowMaterial({ uniforms, vertexShader: boltVertex, fragmentShader: boltFragment }) }
  }, [])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])
  useEffect(() => { geometry.instanceCount = Math.max(3, Math.round(QUALITY[tier].bolts * 0.6)) }, [tier, geometry])

  useFrame(() => {
    if (!mesh.current) return
    const { blue, red } = energy.orbs
    mesh.current.visible = energy.tether > 0.02
    if (!mesh.current.visible) return
    mesh.current.position.copy(blue.pos)
    uniforms.uEnd.value.copy(red.pos).sub(blue.pos)
    uniforms.uT.value = energy.time
    uniforms.uPresence.value = Math.min(1, energy.tether * 1.2)
    uniforms.uCharge.value = energy.tether
    uniforms.uWidth.value = 0.014 + energy.tether * 0.022
  })
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={6} visible={false} />
}
