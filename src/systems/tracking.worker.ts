import type { HandLandmarker } from '@mediapipe/tasks-vision'
import { createLandmarker, detect } from './landmarker'
import type { RawHand } from './types'

export type ToWorker =
  | { type: 'init'; baseUrl: string; preferGpu: boolean }
  | { type: 'frame'; bitmap: ImageBitmap; t: number }
export type FromWorker =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'result'; t: number; hands: RawHand[]; inferenceMs: number }
  | { type: 'error'; stage: 'init' | 'frame'; message: string }

let landmarker: HandLandmarker | null = null
const post = (message: FromWorker) => self.postMessage(message)

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'init') {
    try {
      const created = await createLandmarker(data.baseUrl, data.preferGpu)
      landmarker = created.landmarker
      post({ type: 'ready', delegate: created.delegate })
    } catch (error) {
      post({ type: 'error', stage: 'init', message: String(error) })
    }
    return
  }
  try {
    const start = performance.now()
    const hands = landmarker ? detect(landmarker, data.bitmap, data.t) : []
    post({ type: 'result', t: data.t, hands, inferenceMs: performance.now() - start })
  } catch (error) {
    post({ type: 'error', stage: 'frame', message: String(error) })
  } finally {
    data.bitmap.close()
  }
}
