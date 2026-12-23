import { useCallback, useEffect } from 'react'
import { useStore } from '../state/store'
import type { Facing } from '../systems/types'
import { abilities, audio, demo, recognition, tracking } from '../systems/runtime'

/** Starts, stops and switches input sources. Every method that starts audio runs in a click handler. */
export function useHandTracking() {
  const startCamera = useCallback((options: { facing?: Facing; deviceId?: string } = {}) => {
    audio.unlock()
    abilities.reset()
    recognition.reset()
    demo.reset('manual')
    useStore.setState({ mode: 'camera', cameraId: options.deviceId ?? null })
    void tracking.start(options.facing ?? useStore.getState().facing, options.deviceId)
  }, [])

  const startDemo = useCallback(() => {
    audio.unlock()
    tracking.stop()
    abilities.reset()
    demo.reset('manual')
    useStore.setState({ mode: 'demo', camera: 'idle' })
  }, [])

  return { startCamera, startDemo }
}

/** Page-level concerns: release the camera and silence audio when they are not needed. */
export function useLifecycle() {
  useEffect(() => {
    const onVisibility = () => audio.setSuspended(document.hidden)
    const onLeave = () => tracking.stop()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onLeave)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onLeave)
    }
  }, [])
}
