import { create } from 'zustand'
import type { OrbPhase, PurplePhase } from '../systems/AbilityManager'
import type { AbilityId } from '../config'
import type { CameraStatus } from '../systems/HandTrackingSystem'
import type { Facing, Gesture } from '../systems/types'
import { guessTier, type QualitySetting, type Tier } from '../utils/performance'

/** What the interface shows. Values are quantised so components re-render only when text changes. */
export interface AbilityView {
  blue: { phase: OrbPhase; percent: number; cooldown: number }
  red: { phase: OrbPhase; percent: number; cooldown: number }
  purple: { phase: PurplePhase; percent: number; cooldown: number }
  current: AbilityId | null
  left: Gesture | null
  right: Gesture | null
  /** Both orbs are up but the hands are still apart. */
  canCombine: boolean
}

export interface AppState {
  mode: 'start' | 'camera' | 'demo'
  camera: CameraStatus
  /** Technical reason behind a tracking failure, shown so it can be reported. */
  cameraDetail: string | null
  facing: Facing
  cameras: { id: string; label: string }[]
  cameraId: string | null
  view: AbilityView
  sound: boolean
  volume: number
  quality: QualitySetting
  tier: Tier
  /** Developer mode: the only place camera video or hand landmarks are ever drawn. Off by default. */
  debug: boolean
  settingsOpen: boolean
}

const idle = { phase: 'ready' as const, percent: 0, cooldown: 0 }
const saved = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const savedVolume = Number(saved('volume') ?? 0.8)
const savedQuality = saved('quality') as QualitySetting | null

export const useStore = create<AppState>()(() => ({
  mode: 'start',
  camera: 'idle',
  cameraDetail: null,
  facing: 'user',
  cameras: [],
  cameraId: null,
  view: {
    blue: idle, red: idle, purple: { phase: 'locked', percent: 0, cooldown: 0 },
    current: null, left: null, right: null, canCombine: false,
  },
  sound: saved('sound') !== 'off',
  volume: Number.isFinite(savedVolume) ? savedVolume : 0.8,
  quality: savedQuality && ['auto', 'low', 'medium', 'high'].includes(savedQuality) ? savedQuality : 'auto',
  tier: savedQuality && ['low', 'medium', 'high'].includes(savedQuality) ? (savedQuality as Tier) : guessTier(),
  debug: new URLSearchParams(location.search).get('debug') === '1',
  settingsOpen: false,
}))

export function persist(key: 'sound' | 'volume' | 'quality', value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode: settings simply don't persist.
  }
}
