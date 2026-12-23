import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  BackSide, BoxGeometry, BufferAttribute, Color, CylinderGeometry, FrontSide, InstancedMesh, Matrix4, PlaneGeometry, Quaternion,
  ShaderMaterial, SphereGeometry, Vector3, type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { shared } from '../../shaders/common'
import {
  dustFragment, dustVertex, gateFragment, gateVertex, groundFragment, groundVertex, mistFragment, mistVertex, skyFragment, skyVertex,
} from '../../shaders/Environment'
import { useStore } from '../../state/store'
import { PALETTE, STAGE } from '../../systems/EnergySystem'
import { energy } from '../../systems/runtime'
import { MAX, QUALITY } from '../../utils/performance'
import { glowMaterial, quadGeometry } from '../Effects/materials'

/** A torii gate assembled from chunks that can be blown apart individually. */
function createGateGeometry() {
  const parts: BufferGeometry[] = []
  const add = (g: BufferGeometry, x: number, y: number, z = 0, roll = 0) => {
    g.rotateZ(roll)
    g.translate(x, y, z)
    const n = g.getAttribute('position').count
    g.setAttribute('chunkCenter', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [x, y, z][i % 3]), 3))
    g.setAttribute('chunkId', new BufferAttribute(new Float32Array(n).fill(parts.length), 1))
    g.deleteAttribute('uv')
    parts.push(g)
  }

  for (const side of [-1, 1]) {
    add(new CylinderGeometry(0.62, 0.7, 0.5, 14), side * 4.35, 0.25)
    const segments = 9, height = 7.6
    for (let i = 0; i < segments; i++) {
      const h = height / segments
      const r = (y: number) => 0.43 - 0.0105 * y
      // Columns lean in slightly toward the top.
      add(new CylinderGeometry(r((i + 1) * h), r(i * h), h, 14), side * (4.35 - i * 0.032), 0.5 + (i + 0.5) * h)
    }
    add(new BoxGeometry(0.34, 0.5, 0.95), side * 4.95, 6.52)
  }
  const beam = (count: number, half: number, y: number, h: number, d: number, curve: number) => {
    const w = (half * 2) / count
    for (let i = 0; i < count; i++) {
      const x = -half + (i + 0.5) * w
      const k = x / half
      add(new BoxGeometry(w * 1.012, h, d), x, y + curve * k * k * k * k, 0, Math.atan((4 * curve * k * k * k) / half))
    }
  }
  beam(10, 5.35, 6.5, 0.55, 0.34, 0) // nuki
  beam(12, 6.3, 8.35, 0.5, 0.62, 0.42) // shimaki
  beam(14, 6.75, 8.82, 0.42, 0.95, 0.62) // kasagi
  add(new BoxGeometry(0.62, 1.15, 0.24), 0, 7.42)
  const merged = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  return merged
}

const lights = {
  uTime: shared.uTime, uNoise: shared.uNoise, uLightPos: shared.uLightPos, uLightCol: shared.uLightCol, uLightSize: shared.uLightSize, uDim: shared.uDim,
}

/** The court: eclipse, flooded stone, a procession of gates, mist and dust. */
export function Stage() {
  const tier = useStore((s) => s.tier)

  const rig = useMemo(() => {
    const scar = { uScar: { value: 0 }, uScarColor: { value: new Color() } }
    const gateUniforms = { ...lights, ...scar, uBroken: { value: energy.broken }, uFloor: { value: STAGE.floorY } }
    const gateMaterial = (mirror: number) => new ShaderMaterial({
      defines: { GATES: STAGE.gates }, vertexShader: gateVertex, fragmentShader: gateFragment,
      uniforms: { ...gateUniforms, uMirror: { value: mirror } }, side: mirror ? BackSide : FrontSide,
    })
    const geometry = createGateGeometry()
    const makeGates = (mirror: number) => {
      const mesh = new InstancedMesh(geometry, gateMaterial(mirror), STAGE.gates)
      mesh.frustumCulled = false
      for (let i = 0; i < STAGE.gates; i++) {
        mesh.setMatrixAt(i, new Matrix4().compose(
          new Vector3(Math.sin(i * 2.7) * 0.12, STAGE.floorY, STAGE.gateZ(i)),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.sin(i * 5.1) * 0.025),
          new Vector3(1, 1, 1),
        ))
      }
      return mesh
    }
    const uMirror = { value: 1 }
    return {
      scar, uMirror,
      gates: makeGates(0),
      reflection: makeGates(1),
      sky: new SphereGeometry(1, 48, 32),
      skyMaterial: new ShaderMaterial({ uniforms: lights, vertexShader: skyVertex, fragmentShader: skyFragment, side: BackSide, depthWrite: false }),
      ground: new PlaneGeometry(180, 190).rotateX(-Math.PI / 2),
      groundMaterial: new ShaderMaterial({ uniforms: { ...lights, ...scar, uMirror }, vertexShader: groundVertex, fragmentShader: groundFragment, transparent: true, depthWrite: true }),
      sheet: new PlaneGeometry(1, 1),
      mist: Array.from({ length: MAX.mistLayers }, (_, i) => ({
        z: [-4, -16, -30, -1.2, -50][i],
        height: [6, 9, 14, 3.4, 22][i],
        width: [44, 60, 90, 26, 130][i],
        material: glowMaterial({ uniforms: { ...lights, uSeed: { value: i * 0.37 } }, vertexShader: mistVertex, fragmentShader: mistFragment }),
      })),
      dust: quadGeometry(),
      dustMaterial: glowMaterial({ uniforms: lights, vertexShader: dustVertex, fragmentShader: dustFragment }),
    }
  }, [])

  useEffect(() => () => {
    rig.gates.geometry.dispose()
    for (const m of [rig.gates, rig.reflection]) { (m.material as ShaderMaterial).dispose(); m.dispose() }
    for (const x of [rig.sky, rig.skyMaterial, rig.ground, rig.groundMaterial, rig.sheet, rig.dust, rig.dustMaterial]) x.dispose()
    rig.mist.forEach((m) => m.material.dispose())
  }, [rig])

  const q = QUALITY[tier]
  useEffect(() => {
    rig.dust.instanceCount = q.dust
    rig.uMirror.value = q.reflections ? 1 : 0
  }, [q, rig])

  useFrame(() => {
    const kind = energy.projectile.kind ?? energy.blast.kind
    if (kind) rig.scar.uScarColor.value.copy(PALETTE[kind]).multiplyScalar(2.6)
    // The trench only appears where Purple has passed.
    rig.scar.uScar.value = kind === 'purple' || energy.broken[STAGE.gates - 1] > 0 ? energy.broken[Math.floor(STAGE.gates / 2)] : 0
  })

  return (
    <>
      <mesh geometry={rig.sky} material={rig.skyMaterial} frustumCulled={false} renderOrder={-10} />
      {q.reflections && <primitive object={rig.reflection} renderOrder={-6} />}
      <mesh geometry={rig.ground} material={rig.groundMaterial} position={[0, STAGE.floorY, -72]} renderOrder={-5} />
      <primitive object={rig.gates} renderOrder={-4} />
      {rig.mist.slice(0, q.mistLayers).map((m, i) => (
        <mesh key={i} geometry={rig.sheet} material={m.material} position={[0, STAGE.floorY + m.height * 0.5, m.z]} scale={[m.width, m.height, 1]} renderOrder={-3} />
      ))}
      <mesh geometry={rig.dust} material={rig.dustMaterial} frustumCulled={false} renderOrder={1} />
    </>
  )
}
