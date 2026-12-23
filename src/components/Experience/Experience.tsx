import { PerformanceMonitor } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useMemo } from 'react'
import { createNoiseTexture, shared } from '../../shaders/common'
import { useStore } from '../../state/store'
import { STAGE } from '../../systems/EnergySystem'
import { QUALITY, stepTier } from '../../utils/performance'
import { Impact } from '../Effects/Impact'
import { Orb } from '../Effects/Orb'
import { PostFX } from '../Effects/PostFX'
import { Tether } from '../Effects/Tether'
import { Director } from './Director'
import { Stage } from './Stage'

const adapt = (by: 1 | -1) => useStore.setState((s) => (s.quality === 'auto' ? { tier: stepTier(s.tier, by) } : {}))

export function Experience() {
  const tier = useStore((s) => s.tier)
  useMemo(() => void (shared.uNoise.value ??= createNoiseTexture()), [])

  return (
    <Canvas
      className="!fixed inset-0"
      dpr={[1, QUALITY[tier].maxDpr]}
      camera={{ fov: 50, near: 0.1, far: 400, position: STAGE.camera }}
      gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }}
      flat
      onCreated={(three) => {
        if (import.meta.env.DEV) Object.assign((window as unknown as { __limitless: object }).__limitless, { three })
      }}
    >
      <PerformanceMonitor ms={250} iterations={8} flipflops={4} onDecline={() => adapt(-1)} onIncline={() => adapt(1)} onFallback={() => adapt(-1)}>
        <Director />
        <Stage />
        <Orb id="blue" />
        <Orb id="red" />
        <Orb id="purple" />
        <Tether />
        <Impact />
        <PostFX />
      </PerformanceMonitor>
    </Canvas>
  )
}
