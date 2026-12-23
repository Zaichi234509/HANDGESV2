import type { CameraStatus } from '../../systems/HandTrackingSystem'
import { useHandTracking } from '../../hooks/useHandTracking'
import { useStore } from '../../state/store'

const PROBLEM: Partial<Record<CameraStatus, { title: string; body: string }>> = {
  denied: { title: 'Camera access is blocked', body: 'Allow the camera for this site in your browser’s address bar or settings, then try again.' },
  missing: { title: 'No camera found', body: 'Connect a camera, or pick another one in settings, then try again.' },
  busy: { title: 'The camera is in use', body: 'Close any other app or tab that’s using it, then try again.' },
  lost: { title: 'The camera disconnected', body: 'Reconnect it, then try again. Your settings are still here.' },
  unsupported: { title: 'This browser can’t track hands', body: 'Open the page over HTTPS in a current version of Chrome, Edge, Safari or Firefox.' },
  error: { title: 'Hand tracking didn’t start', body: 'The tracking files couldn’t be loaded or run. Try again, or reload the page.' },
}

export function CameraNotice() {
  const status = useStore((s) => s.camera)
  const detail = useStore((s) => s.cameraDetail)
  const { startCamera, startDemo } = useHandTracking()
  const problem = PROBLEM[status]
  if (!problem) return null
  return (
    <div role="alertdialog" aria-labelledby="camera-problem" aria-describedby="camera-help" className="fixed inset-0 z-30 grid place-items-center bg-ink/70 p-5">
      <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-7">
        <h2 id="camera-problem" className="font-display text-2xl font-extrabold">{problem.title}</h2>
        <p id="camera-help" className="mt-2 text-mute">{problem.body}</p>
        {status === 'error' && detail && <p className="mt-3 text-sm break-words text-mute">Reason: {detail}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          {status !== 'unsupported' && (
            <button autoFocus onClick={() => startCamera()} className="rounded-full bg-paper px-6 py-2.5 font-bold text-ink hover:bg-white">Try again</button>
          )}
          <button onClick={startDemo} className="rounded-full border border-white/35 px-6 py-2.5 font-bold hover:border-white/70">Play without camera</button>
        </div>
      </div>
    </div>
  )
}
