import { Component, useEffect, useState, type ReactNode } from 'react'
import { CameraExperience } from './components/Experience/CameraExperience'
import { Experience } from './components/Experience/Experience'
import { DebugOverlay } from './components/HandTracking/DebugOverlay'
import { CameraNotice } from './components/UI/CameraNotice'
import { Hud } from './components/UI/Hud'
import { SettingsPanel } from './components/UI/SettingsPanel'
import { StartScreen } from './components/UI/StartScreen'
import { toggleFullscreen, toggleSound } from './components/UI/TopBar'
import { useAbilityController, useDemoControls } from './hooks/useAbilityController'
import { useLifecycle } from './hooks/useHandTracking'
import { useStore } from './state/store'
import { supportsWebGL2 } from './utils/performance'

const Unsupported = () => (
  <main className="fixed inset-0 z-40 grid place-items-center bg-ink p-6 text-center">
    <div className="max-w-md">
      <h1 className="font-display text-3xl font-extrabold">This browser can’t draw the scene</h1>
      <p className="mt-3 text-mute">Limitless needs WebGL 2. Turn on hardware acceleration, or open it in a current version of Chrome, Edge, Safari or Firefox.</p>
    </div>
  </main>
)

/** If the renderer dies, say so instead of leaving a black page. */
class RenderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    return this.state.failed ? <Unsupported /> : this.props.children
  }
}

export function App() {
  const [webgl] = useState(supportsWebGL2)
  const mode = useStore((s) => s.mode)
  const debug = useStore((s) => s.debug)
  const settingsOpen = useStore((s) => s.settingsOpen)
  useAbilityController()
  useDemoControls()
  useLifecycle()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, select')) return
      const key = e.key.toLowerCase()
      if (key === 'm') toggleSound()
      else if (key === 'f') toggleFullscreen()
      else if (key === 'd') useStore.setState((s) => ({ debug: !s.debug }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!webgl) return <Unsupported />

  return (
    <>
      <RenderBoundary>
        {mode === 'camera' ? <CameraExperience /> : <Experience />}
      </RenderBoundary>
      {mode === 'start' ? <StartScreen /> : <Hud />}
      {mode === 'camera' && <CameraNotice />}
      {settingsOpen && mode !== 'start' && <SettingsPanel />}
      {debug && mode !== 'start' && <DebugOverlay />}
    </>
  )
}
