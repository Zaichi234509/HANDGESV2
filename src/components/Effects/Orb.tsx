import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, PlaneGeometry, Vector3, type Group } from 'three'
import type { AbilityId } from '../../config'
import { blueEnergy } from '../../shaders/BlueEnergy'
import { shared } from '../../shaders/common'
import { ribbonFragment, ribbonVertex } from '../../shaders/Environment'
import { orbFragment, orbVertex } from '../../shaders/orb'
import {
  boltFragment, boltVertex, debrisFragment, debrisVertex, particleFragment, particleVertex, ringFragment, ringVertex,
} from '../../shaders/ParticleEffects'
import { purpleEnergy } from '../../shaders/PurpleEnergy'
import { redEnergy } from '../../shaders/RedEnergy'
import { useStore } from '../../state/store'
import { energy } from '../../systems/runtime'
import { QUALITY } from '../../utils/performance'
import { glowMaterial, quadGeometry, ringGeometry, rockGeometry, stripGeometry } from './materials'

const LOOK = {
  blue: {
    shader: blueEnergy, flow: -1, rings: 3, boltMode: 0,
    a: new Color(0.05, 0.36, 1.6), b: new Color(0.2, 0.95, 1.7), hot: new Color(1.5, 2.2, 2.8),
  },
  red: {
    shader: redEnergy, flow: 1, rings: 4, boltMode: 1,
    a: new Color(1.5, 0.03, 0.06), b: new Color(1.9, 0.24, 0.08), hot: new Color(2.8, 1.6, 1.2),
  },
  purple: {
    shader: purpleEnergy, flow: 0, rings: 4, boltMode: 0,
    a: new Color(0.55, 0.06, 1.7), b: new Color(1.6, 0.12, 1.3), hot: new Color(2.4, 1.7, 3.0),
  },
}

const TRAIL = 36

/** One complete ability effect: core, rings, lightning, particles, debris and motion trail. */
export function Orb({ id }: { id: AbilityId }) {
  const look = LOOK[id]
  const group = useRef<Group>(null)
  const tier = useStore((s) => s.tier)

  const rig = useMemo(() => {
    const uniforms = {
      uTime: shared.uTime,
      uNoise: shared.uNoise,
      uT: { value: 0 },
      uPresence: { value: 0 },
      uCharge: { value: 0 },
      uEnergy: { value: 0 },
      uSurge: { value: 0 },
      uRadius: { value: 0.3 },
      uSteps: { value: 12 },
      uFlow: { value: look.flow },
      uVel: { value: new Vector3() },
      uColorA: { value: look.a },
      uColorB: { value: look.b },
      uHot: { value: look.hot },
      uSize: { value: 0.012 },
      uScale: { value: 0.07 },
      uMode: { value: look.boltMode },
      uWidth: { value: 0.03 },
      uRate: { value: id === 'red' ? 9 : 7 },
      uEnd: { value: new Vector3() },
      uStrength: { value: 0 },
    }
    const ribbon = new BufferGeometry()
    ribbon.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(DynamicDrawUsage))
    ribbon.setAttribute('age', new BufferAttribute(Float32Array.from({ length: TRAIL * 2 }, (_, i) => Math.floor(i / 2) / (TRAIL - 1)), 1).setUsage(DynamicDrawUsage))
    ribbon.setAttribute('side', new BufferAttribute(Float32Array.from({ length: TRAIL * 2 }, (_, i) => (i % 2 ? 1 : -1)), 1))
    ribbon.setIndex(Array.from({ length: TRAIL - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat())

    return {
      uniforms,
      history: Array.from({ length: TRAIL }, () => new Vector3()),
      core: new PlaneGeometry(2, 2),
      particles: quadGeometry(),
      bolts: stripGeometry(22),
      rings: ringGeometry(96),
      debris: rockGeometry(),
      ribbon,
      materials: {
        core: glowMaterial({ uniforms, vertexShader: orbVertex, fragmentShader: orbFragment(look.shader) }),
        particles: glowMaterial({ uniforms, vertexShader: particleVertex, fragmentShader: particleFragment }),
        bolts: glowMaterial({ uniforms, vertexShader: boltVertex, fragmentShader: boltFragment }),
        rings: glowMaterial({ uniforms, vertexShader: ringVertex, fragmentShader: ringFragment }),
        debris: glowMaterial({ uniforms, vertexShader: debrisVertex, fragmentShader: debrisFragment, depthWrite: true, transparent: false }),
        ribbon: glowMaterial({ uniforms, vertexShader: ribbonVertex, fragmentShader: ribbonFragment }),
      },
    }
  }, [id, look])

  useEffect(() => () => {
    for (const g of [rig.core, rig.particles, rig.bolts, rig.rings, rig.debris, rig.ribbon]) g.dispose()
    for (const m of Object.values(rig.materials)) m.dispose()
  }, [rig])

  useEffect(() => {
    const q = QUALITY[tier]
    const more = id === 'purple' ? 1.4 : 1
    rig.particles.instanceCount = Math.round(q.particles * more)
    rig.bolts.instanceCount = Math.round(q.bolts * more)
    rig.debris.instanceCount = q.debris
    rig.rings.instanceCount = look.rings
    rig.uniforms.uSteps.value = q.volumeSteps
  }, [tier, rig, id, look])

  useFrame((_, dt) => {
    const orb = energy.orbs[id]
    const p = energy.projectile
    const flying = p.kind === id
    const u = rig.uniforms
    const presence = flying ? 1 : orb.presence
    const visible = presence > 0.004
    if (group.current) group.current.visible = visible

    const pos = flying ? p.pos : orb.pos
    const radius = flying ? p.radius : orb.radius
    u.uT.value = flying ? orb.time + p.t * 3 : orb.time
    u.uPresence.value = presence
    u.uCharge.value = flying ? 1 : orb.charge
    u.uEnergy.value = flying ? 1.7 : orb.energy
    u.uSurge.value = flying ? 0.6 : orb.surge
    u.uRadius.value = radius
    u.uVel.value.copy(orb.vel)
    u.uSize.value = 0.008 + radius * 0.012
    u.uScale.value = 0.035 + radius * 0.075
    u.uWidth.value = 0.012 + radius * 0.032

    if (visible && group.current) group.current.position.copy(pos)
    updateRibbon(rig.history, rig.ribbon, pos, radius, visible && presence > 0.3, dt)
    const speed = Math.min(orb.vel.length() / 5, 1)
    u.uStrength.value += ((visible && !flying ? speed * orb.energy : 0) - u.uStrength.value) * Math.min(1, dt * 10)
  })

  const m = rig.materials
  return (
    <>
      <group ref={group} visible={false}>
        <mesh geometry={rig.debris} material={m.debris} frustumCulled={false} />
        <mesh geometry={rig.core} material={m.core} frustumCulled={false} renderOrder={4} />
        <mesh geometry={rig.rings} material={m.rings} frustumCulled={false} renderOrder={5} />
        <mesh geometry={rig.particles} material={m.particles} frustumCulled={false} renderOrder={6} />
        <mesh geometry={rig.bolts} material={m.bolts} frustumCulled={false} renderOrder={7} />
      </group>
      <mesh geometry={rig.ribbon} material={m.ribbon} frustumCulled={false} renderOrder={3} />
    </>
  )
}

const tangent = new Vector3()
const normal = new Vector3()
const toEye = new Vector3()

/** An orb that moves further than this in one frame has jumped, not travelled. */
const JUMP = 1.6
const from = new Vector3()

/** History advances on a 60 Hz clock, so trail length and shape don't depend on frame rate. */
function updateRibbon(history: Vector3[], geometry: BufferGeometry, pos: Vector3, radius: number, live: boolean, dt: number) {
  from.copy(history[0])
  if (!live || from.distanceTo(pos) > JUMP) for (const h of history) h.copy(pos)
  else {
    const ticks = dt * 60
    const steps = Math.min(history.length, Math.max(1, Math.round(ticks)))
    for (let s = 1; s <= steps; s++) {
      for (let i = history.length - 1; i > 0; i--) history[i].lerp(history[i - 1], Math.min(1, ticks))
      history[0].lerpVectors(from, pos, s / steps)
    }
  }
  const attr = geometry.getAttribute('position') as BufferAttribute
  const age = geometry.getAttribute('age') as BufferAttribute
  let length = 0
  for (let i = 1; i < history.length; i++) length += history[i].distanceTo(history[i - 1])
  let travelled = 0
  for (let i = 0; i < history.length; i++) {
    const a = history[Math.max(0, i - 1)], b = history[Math.min(history.length - 1, i + 1)]
    // Taper by distance, not by index: after a standing start the oldest points all sit in one place.
    if (i > 0) travelled += history[i].distanceTo(history[i - 1])
    const t = length > 1e-4 ? Math.min(1, travelled / length) : 1
    age.setX(i * 2, t)
    age.setX(i * 2 + 1, t)
    tangent.copy(a).sub(b)
    toEye.set(0, 0.5, 7.5).sub(history[i])
    normal.crossVectors(tangent, toEye)
    if (normal.lengthSq() < 1e-9) normal.set(0, 1, 0)
    normal.normalize().multiplyScalar(radius * 0.7 * (1 - t))
    const h = history[i]
    attr.setXYZ(i * 2, h.x - normal.x, h.y - normal.y, h.z - normal.z)
    attr.setXYZ(i * 2 + 1, h.x + normal.x, h.y + normal.y, h.z + normal.z)
  }
  attr.needsUpdate = true
  age.needsUpdate = true
}
