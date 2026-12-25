import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { MathUtils, type OrthographicCamera } from 'three'
import { createNoiseTexture, shared } from '../../shaders/common'
import { useStore } from '../../state/store'
import { STAGE } from '../../systems/EnergySystem'
import { energy, step, tracking } from '../../systems/runtime'
import { QUALITY, stepTier } from '../../utils/performance'
import { Impact } from '../Effects/Impact'
import { Orb } from '../Effects/Orb'
import { Tether } from '../Effects/Tether'
import { VideoPlane } from '../Effects/VideoPlane'

const adapt = (by: 1 | -1) => useStore.setState((s) => (s.quality === 'auto' ? { tier: stepTier(s.tier, by) } : {}))

/** Keep the same field of view as the scenery, but use an orthographic screen-space projection. */
function viewForAspect(aspect: number) {
  const fov = aspect < 1 ? 64 : 50
  const halfHeight = Math.tan(MathUtils.degToRad(fov / 2)) * STAGE.camera.z
  return { halfWidth: halfHeight * aspect, halfHeight }
}

function CameraDirector() {
  const camera = useThree((s) => s.camera) as OrthographicCamera
  const size = useThree((s) => s.size)

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const view = viewForAspect(aspect)
    camera.left = -view.halfWidth
    camera.right = view.halfWidth
    camera.top = view.halfHeight
    camera.bottom = -view.halfHeight
    camera.position.copy(STAGE.camera)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const aspect = size.width / Math.max(1, size.height)
    const video = tracking.video
    const videoAspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : aspect
    // Unlike the scenery, the video uses the complete normalized hand coordinates without edge clamps.
    step(dt, { ...viewForAspect(aspect), screenSpace: true, videoAspect })
    shared.uTime.value = energy.time
  })
  return null
}

/** Camera mode is now a live-video experience, with the existing procedural abilities on top. */
export function CameraExperience() {
  const tier = useStore((s) => s.tier)
  useMemo(() => void (shared.uNoise.value ??= createNoiseTexture()), [])

  return (
    <Canvas
      orthographic
      className="!fixed inset-0"
      dpr={[1, QUALITY[tier].maxDpr]}
      camera={{ position: [STAGE.camera.x, STAGE.camera.y, STAGE.camera.z], near: 0.1, far: 200, zoom: 1 }}
      gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }}
      flat
    >
      <PerformanceMonitor ms={250} iterations={8} flipflops={4} onDecline={() => adapt(-1)} onIncline={() => adapt(1)} onFallback={() => adapt(-1)}>
        <CameraDirector />
        <VideoPlane />
        <Orb id="blue" />
        <Orb id="red" />
        <Orb id="purple" />
        <Tether />
        <Impact />
      </PerformanceMonitor>
    </Canvas>
  )
}
