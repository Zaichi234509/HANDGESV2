import { useEffect, useState, type ReactNode } from 'react'
import { persist, useStore } from '../../state/store'
import { audio } from '../../systems/runtime'

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
)

function IconButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} className="grid size-11 place-items-center rounded-full bg-ink/45 text-paper transition-colors hover:bg-white/15">
      <Icon>{children}</Icon>
    </button>
  )
}

export function toggleSound() {
  const sound = !useStore.getState().sound
  audio.unlock()
  useStore.setState({ sound })
  persist('sound', sound ? 'on' : 'off')
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen?.().catch(() => {})
}

export function TopBar() {
  const sound = useStore((s) => s.sound)
  const settingsOpen = useStore((s) => s.settingsOpen)
  const [full, setFull] = useState(false)
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  // iPhones have no element fullscreen, so don't offer it there.
  const canFullscreen = document.fullscreenEnabled

  return (
    <header className="pointer-events-none flex items-start justify-between gap-4">
      <CameraStatus />
      <div className="pointer-events-auto flex gap-1.5">
        <IconButton label={sound ? 'Turn sound off' : 'Turn sound on'} pressed={sound} onClick={toggleSound}>
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
          {sound ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="m16 9.5 5 5m0-5-5 5" />}
        </IconButton>
        <IconButton label="Settings" pressed={settingsOpen} onClick={() => useStore.setState({ settingsOpen: !settingsOpen })}>
          <path d="M4 7h9m5 0h2M4 17h2m5 0h9" /><circle cx="15.5" cy="7" r="2.5" /><circle cx="8.5" cy="17" r="2.5" />
        </IconButton>
        {canFullscreen && (
          <IconButton label={full ? 'Exit full screen' : 'Full screen'} pressed={full} onClick={toggleFullscreen}>
            {full ? <path d="M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5" /> : <path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5" />}
          </IconButton>
        )}
      </div>
    </header>
  )
}

function CameraStatus() {
  const mode = useStore((s) => s.mode)
  const camera = useStore((s) => s.camera)
  const text =
    mode === 'demo' ? 'Demo, no camera'
    : camera === 'requesting' ? 'Waiting for camera permission'
    : camera === 'loading' ? 'Loading hand tracking'
    : camera === 'running' ? 'Camera on'
    : 'Camera off'
  const dot = mode === 'demo' ? 'bg-mute' : camera === 'running' ? 'bg-emerald-400' : camera === 'requesting' || camera === 'loading' ? 'bg-amber-300 motion-safe:animate-pulse' : 'bg-red-tech'
  return (
    <p role="status" className="legible flex h-11 items-center gap-2.5 text-sm">
      <span className={`size-2 rounded-full ${dot}`} />
      {text}
    </p>
  )
}
