import type { HandLandmarker } from '@mediapipe/tasks-vision'
import { CONFIG } from '../config'
import { createLandmarker, detect } from './landmarker'
import type { FromWorker, ToWorker } from './tracking.worker'
import type { Facing, HandFrame, RawHand } from './types'

export type CameraStatus =
  | 'idle' | 'requesting' | 'loading' | 'running'
  | 'denied' | 'missing' | 'busy' | 'lost' | 'unsupported' | 'error'

export interface TrackingStats {
  fps: number
  inferenceMs: number
  delegate: 'GPU' | 'CPU' | null
  threaded: boolean
}

interface Callbacks {
  onFrame: (frame: HandFrame) => void
  /** `detail` is the underlying reason, for problems the status alone can't explain. */
  onStatus: (status: CameraStatus, detail?: string) => void
}

/** Runs the model somewhere. One frame at a time; the caller drops frames while it is busy. */
interface Engine {
  delegate: 'GPU' | 'CPU'
  threaded: boolean
  run(video: HTMLVideoElement, t: number): Promise<{ hands: RawHand[]; inferenceMs: number }>
  dispose(): void
}

const BASE_URL = new URL(import.meta.env.BASE_URL, location.href).href

/** WebGL inference is only a win on real GPUs; on software rasterisers WASM is ~10× faster. */
function hasRealGpu() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !/swiftshader|llvmpipe|software|basic render/i.test(name)
  } catch {
    return false
  }
}

function createWorkerEngine(preferGpu: boolean): Promise<Engine> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./tracking.worker.ts', import.meta.url), { type: 'module' })
    const send = (m: ToWorker, transfer: Transferable[] = []) => worker.postMessage(m, transfer)
    // Results come back in order. Switching cameras can briefly leave more than one in flight.
    const pending: { resolve: (r: { hands: RawHand[]; inferenceMs: number }) => void; reject: (e: Error) => void }[] = []
    const rejectAll = (message: string) => pending.splice(0).forEach((p) => p.reject(new Error(message)))
    const timeout = setTimeout(() => fail('Hand tracking worker timed out'), 45_000)
    const fail = (message: string) => {
      clearTimeout(timeout)
      rejectAll(message)
      worker.terminate()
      reject(new Error(message))
    }

    worker.onerror = (e) => fail(e.message || 'Hand tracking worker failed to start')
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'ready') {
        clearTimeout(timeout)
        resolve({
          delegate: data.delegate,
          threaded: true,
          run: async (video, t) => {
            const bitmap = await createImageBitmap(video)
            return new Promise((res, rej) => {
              pending.push({ resolve: res, reject: rej })
              send({ type: 'frame', bitmap, t }, [bitmap])
            })
          },
          dispose: () => {
            rejectAll('disposed')
            worker.terminate()
          },
        })
      } else if (data.type === 'result') {
        pending.shift()?.resolve(data)
      } else if (data.stage === 'init') {
        fail(data.message)
      } else {
        pending.shift()?.reject(new Error(data.message))
      }
    }
    send({ type: 'init', baseUrl: BASE_URL, preferGpu })
  })
}

async function createMainThreadEngine(preferGpu: boolean): Promise<Engine> {
  const { landmarker, delegate }: { landmarker: HandLandmarker; delegate: 'GPU' | 'CPU' } = await createLandmarker(BASE_URL, preferGpu)
  return {
    delegate,
    threaded: false,
    run: async (video, t) => {
      const start = performance.now()
      const hands = detect(landmarker, video, t)
      return { hands, inferenceMs: performance.now() - start }
    },
    dispose: () => landmarker.close(),
  }
}

async function createEngine(allowGpu: boolean): Promise<Engine> {
  const preferGpu = allowGpu && hasRealGpu()
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined') {
    try {
      return await createWorkerEngine(preferGpu)
    } catch (error) {
      console.warn('Tracking worker unavailable, using the main thread.', error)
    }
  }
  return createMainThreadEngine(preferGpu)
}

function statusFor(error: unknown): CameraStatus {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing'
    case 'NotReadableError':
    case 'AbortError':
      return 'busy'
    case 'NotSupportedError':
      return 'unsupported'
    default:
      return 'error'
  }
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200)

/** Owns the camera, the model and the capture loop. Emits raw hands; interprets nothing. */
export class HandTrackingSystem {
  readonly video: HTMLVideoElement
  readonly stats: TrackingStats = { fps: 0, inferenceMs: 0, delegate: null, threaded: false }
  facing: Facing = 'user'

  private engine: Promise<Engine> | null = null
  /** Cleared for good once the GPU has failed mid-run on this device. */
  private allowGpu = true
  private stream: MediaStream | null = null
  /** Bumped on every start/stop so stale async work can tell it has been superseded. */
  private session = 0
  private lastResult = 0
  private lastT = 0

  constructor(private callbacks: Callbacks) {
    this.video = document.createElement('video')
    this.video.muted = true
    this.video.playsInline = true
    this.video.autoplay = true
  }

  static get supported() {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof WebAssembly !== 'undefined'
  }

  /** Begin downloading the model before the camera is granted. */
  preload() {
    this.engine ??= createEngine(this.allowGpu).catch((error) => {
      this.engine = null
      throw error
    })
    return this.engine
  }

  async start(facing: Facing = this.facing, deviceId?: string) {
    this.stopStream()
    const session = ++this.session
    const { onStatus } = this.callbacks
    if (!HandTrackingSystem.supported) return onStatus('unsupported')

    onStatus('requesting')
    const engineReady = this.preload()
    engineReady.catch(() => {}) // Reported below; avoids an unhandled rejection if the camera fails first.
    try {
      const size = { width: { ideal: CONFIG.tracking.width }, height: { ideal: CONFIG.tracking.height }, frameRate: { ideal: 30 } }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId }, ...size } : { facingMode: facing, ...size },
      })
      if (session !== this.session) return stream.getTracks().forEach((t) => t.stop())

      this.stream = stream
      const track = stream.getVideoTracks()[0]
      const reported = track.getSettings().facingMode
      this.facing = reported === 'environment' || reported === 'user' ? reported : deviceId ? 'user' : facing
      track.addEventListener('ended', () => {
        if (session !== this.session) return
        this.stop()
        onStatus('lost')
      })
      this.video.srcObject = stream
      await this.video.play()

      if (session !== this.session) return
      onStatus('loading')
      const engine = await engineReady
      if (session !== this.session) return
      this.stats.delegate = engine.delegate
      this.stats.threaded = engine.threaded
      onStatus('running')
      this.loop(engine, session)
    } catch (error) {
      if (session !== this.session) return
      console.error(error)
      this.stopStream()
      onStatus(statusFor(error), describe(error))
    }
  }

  stop() {
    this.session++
    this.stopStream()
  }

  async listCameras() {
    if (!navigator.mediaDevices?.enumerateDevices) return []
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId)
  }

  private stopStream() {
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.video.srcObject = null
  }

  /** Pulls the newest camera frame as soon as the previous result is back; never queues. */
  private async loop(engine: Engine, session: number) {
    let failures = 0
    while (session === this.session) {
      await this.nextFrame()
      if (session !== this.session) return
      if (this.video.readyState < 2 || document.hidden) continue
      try {
        const t = Math.max(performance.now(), this.lastT + 1)
        this.lastT = t
        const { hands, inferenceMs } = await engine.run(this.video, t)
        if (session !== this.session) return
        failures = 0
        this.measure(inferenceMs)
        this.callbacks.onFrame({ t, aspect: this.video.videoWidth / this.video.videoHeight, hands, inferenceMs })
      } catch (error) {
        if (session !== this.session) return
        if (++failures < 5) continue
        console.error(error)
        engine.dispose()
        this.engine = null
        if (engine.delegate === 'GPU') {
          // Some drivers accept the model and then fail on real frames. The CPU is slower but dependable.
          this.allowGpu = false
          try {
            engine = await this.preload()
            if (session !== this.session) return
            this.stats.delegate = engine.delegate
            this.stats.threaded = engine.threaded
            failures = 0
            continue
          } catch (cpuError) {
            if (session !== this.session) return
            error = cpuError
          }
        }
        this.stop()
        this.callbacks.onStatus('error', describe(error))
        return
      }
    }
  }

  private nextFrame() {
    return new Promise<void>((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        resolve()
      }
      if ('requestVideoFrameCallback' in this.video) this.video.requestVideoFrameCallback(finish)
      else requestAnimationFrame(finish)
      setTimeout(finish, 250) // Neither callback fires for a stalled camera or hidden tab.
    })
  }

  private measure(inferenceMs: number) {
    const now = performance.now()
    if (this.lastResult) this.stats.fps += (1000 / (now - this.lastResult) - this.stats.fps) * 0.1
    this.stats.inferenceMs += (inferenceMs - this.stats.inferenceMs) * 0.1
    this.lastResult = now
  }
}
