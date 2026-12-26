import { HandLandmarker } from '@mediapipe/tasks-vision'
import loaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasmPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import { CONFIG } from '../config'
import { dedupeHands } from '../utils/handMerging'
import type { RawHand, Side } from './types'

export interface LandmarkerInfo {
  delegate: 'GPU' | 'CPU'
}

type DetectableImage = TexImageSource & ImageBitmapSource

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

// A full-frame pass and its two optional crop passes all use the same video-mode graph. MediaPipe
// requires strictly increasing timestamps, even when the caller's frame timestamp is unchanged.
const lastTimestamps = new WeakMap<HandLandmarker, number>()
const fallbackStates = new WeakMap<HandLandmarker, { frame: number; lastCount: number }>()

function nextTimestamp(landmarker: HandLandmarker, requested: number): number {
  const previous = lastTimestamps.get(landmarker) ?? -Infinity
  const timestamp = Math.max(requested, previous + 1)
  lastTimestamps.set(landmarker, timestamp)
  return timestamp
}

function detectOne(landmarker: HandLandmarker, image: DetectableImage, t: number): RawHand[] {
  const result = landmarker.detectForVideo(image as HTMLVideoElement, nextTimestamp(landmarker, t))
  const hands: RawHand[] = []
  for (let i = 0; i < result.landmarks.length; i++) {
    const landmarks = result.landmarks[i]
    const world = result.worldLandmarks[i]
    if (landmarks.length !== 21 || world?.length !== 21) continue
    hands.push({
      side: (result.handedness[i]?.[0]?.categoryName ?? 'Right').toLowerCase() as Side,
      score: result.handedness[i]?.[0]?.score ?? 0,
      landmarks: landmarks.map(({ x, y, z }) => ({ x, y, z })),
      world: world.map(({ x, y, z }) => ({ x, y, z })),
    })
  }
  return hands
}

interface ImageSize { width: number; height: number }

function imageSize(image: DetectableImage): ImageSize | null {
  const source = image as unknown as {
    width?: number
    height?: number
    videoWidth?: number
    videoHeight?: number
    naturalWidth?: number
    naturalHeight?: number
  }
  const width = source.videoWidth || source.naturalWidth || source.width
  const height = source.videoHeight || source.naturalHeight || source.height
  if (typeof width !== 'number' || typeof height !== 'number' || width <= 0 || height <= 0) return null
  return { width, height }
}

/** Crop without transferring another bitmap; this works for video, ImageBitmap and canvas input. */
function cropImage(image: DetectableImage, sx: number, width: number, height: number): DetectableImage | null {
  const canvas = typeof document !== 'undefined'
    ? document.createElement('canvas')
    : typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : null
  if (!canvas) return null
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d') as unknown as CanvasRenderingContext2D | null
  if (!context) return null
  try {
    context.drawImage(image as CanvasImageSource, sx, 0, width, height, 0, 0, width, height)
  } catch {
    return null
  }
  return canvas as unknown as DetectableImage
}

function inFullFrame(hand: RawHand, sx: number, cropWidth: number, fullWidth: number): RawHand {
  return {
    ...hand,
    landmarks: hand.landmarks.map((p) => ({ ...p, x: (sx + p.x * cropWidth) / fullWidth })),
  }
}

/**
 * Detect hands in the full frame, then retry the two halves when the full-frame pass found fewer
 * than two. Close hands can merge into one full-frame ROI; separate crops often recover both.
 * Cropped landmarks are mapped back to the original image before the normal recogniser sees them.
 */
export function detect(landmarker: HandLandmarker, image: DetectableImage, t: number): RawHand[] {
  const state = fallbackStates.get(landmarker) ?? { frame: 0, lastCount: 0 }
  state.frame += 1
  const remember = (hands: RawHand[]) => {
    state.lastCount = hands.length
    fallbackStates.set(landmarker, state)
    return hands
  }

  const full = detectOne(landmarker, image, t)
  if (full.length >= 2) return remember(full)

  const size = imageSize(image)
  if (!size || size.width < 2 || size.height < 2) return remember(full)
  // Always try the crops on the first pass and while a previous pass found two hands. Otherwise
  // search every third frame instead of tripling inference cost during ordinary one-hand use.
  const shouldFallback = state.frame === 1 || state.lastCount >= 2 || state.frame % 3 === 1
  if (!shouldFallback) return remember(full)

  const midpoint = Math.floor(size.width / 2)
  const halves = [
    { sx: 0, width: midpoint },
    { sx: midpoint, width: size.width - midpoint },
  ]
  const candidates = [...full]

  for (let i = 0; i < halves.length; i++) {
    const half = halves[i]
    if (half.width < 2) continue
    const cropped = cropImage(image, half.sx, half.width, size.height)
    if (!cropped) continue
    try {
      const detected = detectOne(landmarker, cropped, t + i + 1)
      candidates.push(...detected.map((hand) => inFullFrame(hand, half.sx, half.width, size.width)))
    } catch {
      // The full-frame result is still useful if a particular backend rejects a crop.
    }
  }
  return remember(dedupeHands(candidates, size.width / size.height))
}
