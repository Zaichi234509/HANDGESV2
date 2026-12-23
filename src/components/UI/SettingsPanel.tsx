import { useEffect, useRef } from 'react'
import { useHandTracking } from '../../hooks/useHandTracking'
import { persist, useStore } from '../../state/store'
import { guessTier, type QualitySetting } from '../../utils/performance'
import { VolumeControl } from '../Audio/VolumeControl'

const QUALITIES: { id: QualitySetting; label: string }[] = [
  { id: 'auto', label: 'Automatic' }, { id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' },
]

export function SettingsPanel() {
  const { mode, quality, tier, debug, cameras, cameraId, facing, camera } = useStore()
  const { startCamera, startDemo } = useHandTracking()
  const panel = useRef<HTMLDivElement>(null)
  const close = () => useStore.setState({ settingsOpen: false })

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus()
    }
  }, [])

  const select = 'w-full rounded-lg border border-line bg-ink px-3 py-2.5'
  const button = 'rounded-full border border-white/35 px-5 py-2 font-bold hover:border-white/70'

  return (
    <div className="fixed inset-0 z-20" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={panel} role="dialog" aria-label="Settings" tabIndex={-1}
        className="absolute top-18 right-4 flex max-h-[calc(100dvh-6rem)] w-[min(21rem,calc(100vw-2rem))] flex-col gap-5 overflow-y-auto rounded-2xl border border-line bg-panel p-5 outline-none"
      >
        <VolumeControl />

        <label className="flex flex-col gap-2">
          <span className="font-bold">Visual quality</span>
          <select
            className={select} value={quality}
            onChange={(e) => {
              const q = e.target.value as QualitySetting
              persist('quality', q)
              useStore.setState({ quality: q, tier: q === 'auto' ? guessTier() : q })
            }}
          >
            {QUALITIES.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
          </select>
          {quality === 'auto' && <span className="text-sm text-mute">Adjusts to your frame rate. Currently {tier}.</span>}
        </label>

        {mode === 'camera' && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-2">
              <span className="font-bold">Camera</span>
              <select
                className={select} value={cameraId ?? ''} disabled={camera !== 'running'}
                onChange={(e) => startCamera(e.target.value ? { deviceId: e.target.value } : {})}
              >
                <option value="">Default</option>
                {cameras.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            {matchMedia('(pointer: coarse)').matches && (
              <button className={button} onClick={() => startCamera({ facing: facing === 'user' ? 'environment' : 'user' })}>
                {facing === 'user' ? 'Use rear camera' : 'Use front camera'}
              </button>
            )}
          </div>
        )}

        <button className={button} onClick={() => { close(); if (mode === 'camera') startDemo(); else startCamera() }}>
          {mode === 'camera' ? 'Play without camera' : 'Use my camera'}
        </button>

        <label className="flex items-start justify-between gap-4 border-t border-line pt-4">
          <span>
            <span className="block font-bold">Developer mode</span>
            <span className="text-sm text-mute">Shows the camera image, hand landmarks and timings.</span>
          </span>
          <input type="checkbox" className="mt-1 size-5 accent-purple-tech" checked={debug} onChange={(e) => useStore.setState({ debug: e.target.checked })} />
        </label>
      </div>
    </div>
  )
}
