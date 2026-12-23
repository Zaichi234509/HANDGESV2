import gsap from 'gsap'
import { useStore } from '../state/store'
import { AbilityManager } from './AbilityManager'
import { AudioManager } from './AudioManager'
import { DemoInput } from './DemoInput'
import { EnergySystem } from './EnergySystem'
import { GestureRecognitionSystem } from './GestureRecognitionSystem'
import { HandTrackingSystem } from './HandTrackingSystem'

/**
 * The one place the systems meet:
 *
 *   camera → tracking → recognition ─┐
 *                                    ├─ ControlFrame → abilities → energy → rendering
 *                      demo input ───┘                          └→ audio
 */
export const recognition = new GestureRecognitionSystem()
export const demo = new DemoInput()
export const abilities = new AbilityManager()
export const energy = new EnergySystem(abilities)
export const audio = new AudioManager()

export const tracking = new HandTrackingSystem({
  onFrame: (frame) => recognition.update(frame),
  onStatus: (camera, detail) => {
    if (camera !== 'running') recognition.reset()
    else {
      recognition.facing = tracking.facing
      useStore.setState({ facing: tracking.facing })
      void refreshCameras()
    }
    useStore.setState({ camera, cameraDetail: detail ?? null })
  },
})

abilities.on((e) => {
  if (useStore.getState().mode !== 'start') audio.onAbility(e)
  // The demo has no hand to lower, so firing lets go of the pose.
  if (e.type === 'release' && demo.held) demo.held = null
})
energy.onCue((c) => {
  if (useStore.getState().mode !== 'start') audio.onCue(c)
})

async function refreshCameras() {
  const devices = await tracking.listCameras()
  useStore.setState({ cameras: devices.map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` })) })
}

/** Advance the rules and the simulation by one rendered frame. */
export function step(dt: number, view: { halfWidth: number; halfHeight: number }) {
  const camera = useStore.getState().mode === 'camera'
  abilities.update(camera ? recognition.control : demo.update(dt), dt)
  energy.update(dt, view)

  const { blue, red, purple } = energy.orbs
  audio.update({
    blue: blue.presence,
    red: red.presence,
    purple: purple.presence,
    blueCharge: blue.charge,
    redCharge: red.charge,
    purpleCharge: purple.charge,
    bluePan: blue.pos.x / view.halfWidth,
    redPan: red.pos.x / view.halfWidth,
  })
}

// Handy when developing; stripped from production builds.
if (import.meta.env.DEV) Object.assign(window, { __limitless: { recognition, demo, abilities, energy, audio, tracking, useStore, step, gsap } })
