import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  DoubleSide, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector2, VideoTexture,
} from 'three'
import { tracking } from '../../systems/runtime'

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`

/** Draw the camera locally, cropped like CSS object-fit: cover, with an optional selfie mirror. */
const fragment = /* glsl */ `
precision highp float;
uniform sampler2D uVideo;
uniform vec2 uVideoSize;
uniform vec2 uResolution;
uniform float uMirror;
varying vec2 vUv;
void main() {
  float screenAspect = max(uResolution.x / max(uResolution.y, 1.), .0001);
  float videoAspect = max(uVideoSize.x / max(uVideoSize.y, 1.), .0001);
  vec2 uv = vUv;
  if (videoAspect > screenAspect) {
    uv.x = (uv.x - .5) * (screenAspect / videoAspect) + .5;
  } else {
    uv.y = (uv.y - .5) * (videoAspect / screenAspect) + .5;
  }
  if (uMirror > .5) uv.x = 1. - uv.x;
  gl_FragColor = vec4(texture2D(uVideo, uv).rgb, 1.);
}
`

/** The live camera is a texture in the same scene as the effects, so they share one projection. */
export function VideoPlane() {
  const mesh = useRef<Mesh>(null)
  const { camera, size } = useThree()
  const rig = useMemo(() => {
    const texture = new VideoTexture(tracking.video)
    texture.colorSpace = SRGBColorSpace
    texture.minFilter = texture.magFilter = LinearFilter
    const uniforms = {
      uVideo: { value: texture },
      uVideoSize: { value: new Vector2(640, 480) },
      uResolution: { value: new Vector2(1, 1) },
      uMirror: { value: 1 },
    }
    const geometry = new PlaneGeometry(2, 2)
    const material = new ShaderMaterial({
      uniforms, vertexShader: vertex, fragmentShader: fragment,
      depthWrite: false, depthTest: false, side: DoubleSide,
    })
    return { texture, geometry, material, uniforms }
  }, [])

  useEffect(() => () => {
    rig.texture.dispose()
    rig.geometry.dispose()
    rig.material.dispose()
  }, [rig])

  useFrame(() => {
    const video = tracking.video
    const u = rig.uniforms
    u.uVideoSize.value.set(video.videoWidth || 640, video.videoHeight || 480)
    u.uResolution.value.set(size.width, size.height)
    u.uMirror.value = tracking.facing === 'user' ? 1 : 0
    if (mesh.current) {
      const cam = camera as OrthographicCamera
      mesh.current.scale.set((cam.right - cam.left) / 2, (cam.top - cam.bottom) / 2, 1)
    }
    // VideoTexture also updates from requestVideoFrameCallback; this covers browsers without it.
    if (video.readyState >= 2) rig.texture.needsUpdate = true
  })

  return <mesh ref={mesh} geometry={rig.geometry} material={rig.material} position={[0, 0, -2]} renderOrder={-100} frustumCulled={false} />
}
