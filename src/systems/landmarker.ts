import { HandLandmarker } from '@mediapipe/tasks-vision'
import loaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasmPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import { CONFIG } from '../config'
import type { RawHand, Side } from './types'

export interface LandmarkerInfo {
  delegate: 'GPU' | 'CPU'
}

/**
 * Loads the hand model from our own origin. Shared by the worker and the main-thread fallback.
 * MediaPipe normally injects a <script> tag or uses importScripts; importing the module build and
 * registering its factory ourselves works in every context, including module workers.
 *
 * The runtime files are imported as assets, so every build includes them whatever command starts it.
 */
export async function createLandmarker(baseUrl: string, preferGpu: boolean) {
  const loaderUrl = new URL(loaderPath, baseUrl).href
  const wasm = {
    wasmLoaderPath: '',
    wasmBinaryPath: new URL(wasmPath, baseUrl).href,
  }
  const factory = (await import(/* @vite-ignore */ loaderUrl)).default

  const build = async (delegate: 'GPU' | 'CPU') => {
    ;(globalThis as { ModuleFactory?: unknown }).ModuleFactory = factory
    const landmarker = await HandLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: `${baseUrl}mediapipe/hand_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numHands: CONFIG.tracking.maxHands,
      minHandDetectionConfidence: CONFIG.tracking.minDetectionConfidence,
      minHandPresenceConfidence: CONFIG.tracking.minPresenceConfidence,
      minTrackingConfidence: CONFIG.tracking.minTrackingConfidence,
    })
    return { landmarker, delegate }
  }

  if (preferGpu) {
    try {
      return await build('GPU')
    } catch (error) {
      console.warn('GPU hand tracking unavailable, using CPU.', error)
    }
  }
  return build('CPU')
}

export function detect(landmarker: HandLandmarker, image: TexImageSource & ImageBitmapSource, t: number): RawHand[] {
  const result = landmarker.detectForVideo(image as HTMLVideoElement, t)
  return result.landmarks.map((landmarks, i) => ({
    side: (result.handedness[i]?.[0]?.categoryName ?? 'Right').toLowerCase() as Side,
    score: result.handedness[i]?.[0]?.score ?? 0,
    landmarks: landmarks.map(({ x, y, z }) => ({ x, y, z })),
    world: result.worldLandmarks[i].map(({ x, y, z }) => ({ x, y, z })),
  }))
}
