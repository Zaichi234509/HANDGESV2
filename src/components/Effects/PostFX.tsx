import { useFrame, useThree } from '@react-three/fiber'
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, RenderPass } from 'postprocessing'
import { useEffect, useMemo } from 'react'
import { HalfFloatType, NoToneMapping, Uniform, Vector2, Vector3, Vector4, type PerspectiveCamera } from 'three'
import { distortionFragment } from '../../shaders/Distortion'
import { useStore } from '../../state/store'
import { energy } from '../../systems/runtime'
import { QUALITY } from '../../utils/performance'

const vec4s = (n: number) => Array.from({ length: n }, () => new Vector4())

class LimitlessEffect extends Effect {
  constructor() {
    super('LimitlessEffect', distortionFragment, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ['uOrbs', new Uniform(vec4s(3))],
        ['uWaves', new Uniform(vec4s(4))],
        ['uFlash', new Uniform(new Vector3())],
        ['uFlashAt', new Uniform(new Vector2(0.5, 0.5))],
        ['uBlur', new Uniform(0)],
        ['uClock', new Uniform(0)],
        ['uFringe', new Uniform(0)],
      ]),
    })
  }
}

const projected = new Vector3()

/** Bloom, lens distortion, radial motion blur and grading in a single merged pass. */
export function PostFX() {
  const { gl, scene, camera, size } = useThree()
  const tier = useStore((s) => s.tier)

  const { composer, effect } = useMemo(() => {
    gl.toneMapping = NoToneMapping
    const q = QUALITY[tier]
    const composer = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: q.msaa })
    const effect = new LimitlessEffect()
    const bloom = new BloomEffect({
      mipmapBlur: true, intensity: 1.15, radius: 0.74, levels: q.bloomLevels, luminanceThreshold: 0.42, luminanceSmoothing: 0.4,
      blendFunction: BlendFunction.ADD,
    })
    composer.addPass(new RenderPass(scene, camera))
    composer.addPass(new EffectPass(camera, bloom, effect))
    return { composer, effect }
  }, [gl, scene, camera, tier])

  useEffect(() => () => composer.dispose(), [composer])
  useEffect(() => composer.setSize(size.width, size.height), [composer, size, tier])

  // Compile everything up front, hidden effects included, so the first Hollow Purple doesn't stutter.
  // Programs are keyed by output format, hence compiling against the buffer they will render into.
  useEffect(() => {
    gl.setRenderTarget(composer.inputBuffer)
    void gl.compileAsync(scene, camera).catch(() => {})
    gl.setRenderTarget(null)
  }, [gl, scene, camera, composer])

  useFrame((_, dt) => {
    const cam = camera as PerspectiveCamera
    const half = Math.tan((cam.fov * Math.PI) / 360)
    const toScreen = (out: Vector4, world: Vector3, radius: number, strength: number) => {
      projected.copy(world).project(cam)
      const depth = Math.max(cam.position.distanceTo(world), 0.1)
      out.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5, radius / (2 * half * depth), projected.z < 1 ? strength : 0)
    }
    const u = effect.uniforms
    const orbs = u.get('uOrbs')!.value as Vector4[]
    const p = energy.projectile
    ;(['blue', 'red', 'purple'] as const).forEach((id, i) => {
      const o = energy.orbs[id]
      const flying = p.kind === id
      toScreen(orbs[i], flying ? p.pos : o.pos, flying ? p.radius : o.radius, flying ? 1.2 : o.presence * (0.45 + 0.65 * o.charge) + o.surge * 0.15 * o.presence)
    })
    const waves = u.get('uWaves')!.value as Vector4[]
    energy.waves.forEach((w, i) => {
      const grow = 1 - Math.pow(1 - w.t, 2)
      toScreen(waves[i], w.pos, w.reach * grow, w.strength * Math.pow(1 - w.t, 1.5))
    })
    const { fx } = energy
    ;(u.get('uFlash')!.value as Vector3).set(energy.flashColor.r, energy.flashColor.g, energy.flashColor.b).multiplyScalar(fx.flash)
    projected.copy(energy.flashAt).project(cam)
    ;(u.get('uFlashAt')!.value as Vector2).set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5)
    u.get('uBlur')!.value = fx.blur
    u.get('uClock')!.value = energy.time % 1000
    u.get('uFringe')!.value = (0.01 + 0.02 * fx.shake) * (1 - Math.min(1, fx.blur * 2)) + 0.006 * energy.orbs.purple.presence
    composer.render(dt)
  }, 1)
  return null
}
