import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { MathUtils, type PerspectiveCamera } from 'three'
import { shared } from '../../shaders/common'
import { PALETTE, STAGE } from '../../systems/EnergySystem'
import { energy, step } from '../../systems/runtime'
import { damp } from '../../utils/math'

const LIGHT_GAIN = { blue: 3.4, red: 3.2, purple: 4.4 }

/** Runs first each frame: advances the simulation, publishes light, moves the camera. */
export function Director() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 })

  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / innerWidth) * 2 - 1
      pointer.current.y = (e.clientY / innerHeight) * 2 - 1
    }
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => void (energy.comfort = query.matches ? 0.2 : 1)
    apply()
    query.addEventListener('change', apply)
    window.addEventListener('pointermove', move)
    return () => {
      window.removeEventListener('pointermove', move)
      query.removeEventListener('change', apply)
    }
  }, [])

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1) // A stalled tab must not fast-forward an ability.
    const aspect = state.size.width / Math.max(1, state.size.height)
    const baseFov = aspect < 1 ? 64 : 50
    const halfHeight = Math.tan(MathUtils.degToRad(baseFov / 2)) * STAGE.camera.z
    step(dt, { halfHeight, halfWidth: halfHeight * aspect })

    const { fx, orbs, projectile, blast, time } = energy
    shared.uTime.value = time
    shared.uDim.value = fx.dim
    ;(['blue', 'red', 'purple'] as const).forEach((id, i) => {
      const o = orbs[id]
      const flying = projectile.kind === id
      const bursting = blast.kind === id
      const pos = flying ? projectile.pos : bursting ? blast.pos : o.pos
      const power = flying ? 1.5 : bursting ? energy.blastGlow * 5 : o.energy
      shared.uLightPos.value[i].copy(pos)
      shared.uLightCol.value[i].copy(PALETTE[id]).multiplyScalar(power * LIGHT_GAIN[id])
      shared.uLightSize.value[i] = flying ? projectile.radius : bursting ? blast.size * 0.4 : Math.max(o.radius, 0.12)
    })

    const p = pointer.current
    p.sx += (p.x - p.sx) * damp(2.5, dt)
    p.sy += (p.y - p.sy) * damp(2.5, dt)
    // Layered sines rather than noise: trauma-style shake that never jumps between frames.
    const trauma = fx.shake * fx.shake * 0.34
    const t = state.clock.elapsedTime
    const sx = (Math.sin(t * 47) + Math.sin(t * 31.3 + 2)) * 0.5 * trauma
    const sy = (Math.sin(t * 41.7 + 4) + Math.sin(t * 28.1)) * 0.5 * trauma
    camera.position.set(
      STAGE.camera.x + p.sx * 0.28 + Math.sin(t * 0.21) * 0.05 + sx,
      STAGE.camera.y - p.sy * 0.12 + Math.sin(t * 0.27) * 0.05 + sy,
      STAGE.camera.z,
    )
    camera.lookAt(p.sx * 0.1 + sx * 0.4, 0.5 + sy * 0.4, -20)
    camera.rotateZ(sx * 0.12)
    const fov = baseFov - fx.zoom * 7
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
  }, -1)
  return null
}
