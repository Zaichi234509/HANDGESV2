import { useEffect } from 'react'
import { useStore, type AbilityView } from '../state/store'
import { abilities, audio, demo, recognition } from '../systems/runtime'

const percent = (v: number) => Math.round(v * 100)
const tenths = (v: number) => Math.ceil(v * 10) / 10

function snapshot(): AbilityView {
  const { blue, red, purple } = abilities
  const camera = useStore.getState().mode === 'camera'
  const progress = purple.phase === 'combining' ? purple.progress : purple.charge
  return {
    blue: { phase: blue.phase, percent: percent(blue.charge), cooldown: tenths(blue.cooldown) },
    red: { phase: red.phase, percent: percent(red.charge), cooldown: tenths(red.cooldown) },
    purple: { phase: purple.phase, percent: percent(progress), cooldown: tenths(purple.cooldown) },
    current: abilities.current,
    left: camera ? (recognition.control.left?.gesture ?? null) : null,
    right: camera ? (recognition.control.right?.gesture ?? null) : null,
    canCombine: !!blue.side && !!red.side && !abilities.fusing && purple.cooldown === 0,
  }
}

/** Mirrors the simulation into the store about 15 times a second, and only when something changed. */
export function useAbilityController() {
  useEffect(() => {
    let last = ''
    const timer = setInterval(() => {
      const view = snapshot()
      const key = JSON.stringify(view)
      if (key === last) return
      last = key
      useStore.setState({ view })
    }, 66)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const apply = () => {
      const { sound, volume } = useStore.getState()
      audio.setEnabled(sound)
      audio.setVolume(volume)
    }
    apply()
    return useStore.subscribe(apply)
  }, [])
}

/** Pointer, touch and keyboard control for the no-camera demo. */
export function useDemoControls() {
  const mode = useStore((s) => s.mode)
  useEffect(() => {
    if (mode !== 'demo') return
    // Only over the scene, so reaching for a button doesn't drag the orb along.
    const onMove = (e: PointerEvent) => {
      if ((e.target as Element).tagName === 'CANVAS') demo.point(e.clientX / innerWidth, e.clientY / innerHeight)
    }
    const onWheel = (e: WheelEvent) => demo.reach(-e.deltaY * 0.0012)
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement).closest('input, select, [role=dialog]')) return
      if (e.key === '1') demo.toggle('blue')
      else if (e.key === '2') demo.toggle('red')
      else if (e.key === '3') demo.toggle('purple')
      else if (e.key === 'Escape') demo.hold(null)
      else if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) {
        e.preventDefault()
        demo.push()
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onMove)
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
    }
  }, [mode])
}
