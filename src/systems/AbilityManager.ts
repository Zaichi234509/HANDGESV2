import { CONFIG, type AbilityId } from '../config'
import { lerp } from '../utils/math'
import type { ControlFrame, Gesture, HandIntent, Side } from './types'

export type OrbPhase = 'ready' | 'charging' | 'active' | 'cooldown'
export type PurplePhase = 'locked' | 'combining' | 'charging' | 'ready' | 'released'

export interface OrbState {
  phase: OrbPhase
  /** Which hand holds it. */
  side: Side | null
  charge: number
  /** 0 = none, 1–4 = activation, gathering, expansion, maximum. */
  stage: number
  x: number
  y: number
  proximity: number
  /** Seconds left, and the length it started from. */
  cooldown: number
  cooldownTotal: number
}

export interface PurpleState {
  phase: PurplePhase
  /** Fusion animation, 0..1. */
  progress: number
  charge: number
  x: number
  y: number
  proximity: number
  cooldown: number
  cooldownTotal: number
  /** Seconds since release. */
  releasedFor: number
}

export type AbilityEvent =
  | { type: 'activate'; ability: 'blue' | 'red' }
  | { type: 'stage'; ability: 'blue' | 'red'; stage: number }
  | { type: 'end'; ability: AbilityId; reason: 'cancel' | 'idle' | 'lost' }
  | { type: 'release'; ability: AbilityId }
  | { type: 'combine' }
  | { type: 'split' }
  | { type: 'fused' }
  | { type: 'charged' }
  | { type: 'relock' }

const POSE: Record<'blue' | 'red', Gesture> = { blue: 'point', red: 'two' }
const PREFERRED: Record<'blue' | 'red', Side> = { blue: 'left', red: 'right' }

const newOrb = (): OrbState => ({
  phase: 'ready', side: null, charge: 0, stage: 0, x: 0.5, y: 0.5, proximity: 0.4, cooldown: 0, cooldownTotal: 1,
})

/**
 * The rules of the technique, as a deterministic state machine.
 * Input: what the hands are doing. Output: ability state plus events. No DOM, no Three.js, no clock.
 */
export class AbilityManager {
  readonly blue = newOrb()
  readonly red = newOrb()
  readonly purple: PurpleState = {
    phase: 'locked', progress: 0, charge: 0, x: 0.5, y: 0.5, proximity: 0.4, cooldown: 0, cooldownTotal: 1, releasedFor: 0,
  }

  private listeners = new Set<(e: AbilityEvent) => void>()
  private unclear = { blue: 0, red: 0 }
  private nearFor = 0
  private oneLostFor = 0
  private bothLostFor = 0
  private fistFor = 0

  on(fn: (e: AbilityEvent) => void) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  private emit(e: AbilityEvent) {
    for (const fn of this.listeners) fn(e)
  }

  get fusing() {
    const p = this.purple.phase
    return p === 'combining' || p === 'charging' || p === 'ready'
  }

  /** The ability that currently owns the screen, if any. */
  get current(): AbilityId | null {
    if (this.fusing || this.purple.phase === 'released') return 'purple'
    const b = this.blue.side, r = this.red.side
    if (b && r) return this.blue.charge > this.red.charge ? 'blue' : 'red'
    return b ? 'blue' : r ? 'red' : null
  }

  /** Drop everything without cooldowns, e.g. when the input source changes. */
  reset() {
    for (const id of ['blue', 'red'] as const) if (this[id].side) this.endOrb(id, 'idle', 0)
    if (this.fusing) this.emit({ type: 'end', ability: 'purple', reason: 'idle' })
    Object.assign(this.purple, { phase: 'locked', progress: 0, charge: 0, cooldown: 0, releasedFor: 0 })
  }

  update(control: ControlFrame, dt: number) {
    for (const s of [this.blue, this.red]) {
      if (s.phase === 'cooldown') {
        s.cooldown -= dt
        if (s.cooldown <= 0) Object.assign(s, { phase: 'ready', cooldown: 0 })
      }
    }
    this.purple.cooldown = Math.max(0, this.purple.cooldown - dt)

    if (this.purple.phase === 'released') return this.updateReleased(dt)
    if (this.fusing) return this.updateFusion(control, dt)
    this.updateOrb('blue', control, dt)
    this.updateOrb('red', control, dt)
    this.updateCombine(control, dt)
  }

  // ── Blue and Red ────────────────────────────────────────────────────────────────────────────

  private updateOrb(id: 'blue' | 'red', control: ControlFrame, dt: number) {
    const s = this[id]
    if (s.phase === 'cooldown') return

    if (!s.side) {
      const hand = this.findHand(id, control)
      if (!hand) return
      s.side = hand.side
      s.phase = 'charging'
      s.charge = 0
      s.stage = 1
      this.unclear[id] = 0
      this.follow(s, hand)
      this.emit({ type: 'activate', ability: id })
      return
    }

    const hand = control[s.side]
    if (hand?.gesture === 'fist') return this.endOrb(id, 'cancel')
    if (hand?.gesture === 'open') return this.endOrb(id, 'idle')

    if (hand) this.follow(s, hand)

    if (hand && s.charge >= 1 && hand.push >= 1) {
      this.endOrb(id, null, id === 'blue' ? CONFIG.ability.cooldownSeconds.blueReleased : CONFIG.ability.cooldownSeconds.redReleased)
      this.emit({ type: 'release', ability: id })
      return
    }

    if (hand?.gesture === POSE[id]) {
      this.unclear[id] = 0
      s.charge = Math.min(1, s.charge + (dt / CONFIG.ability.chargeSeconds[id]) * lerp(0.8, 1.35, s.proximity))
      const stage = CONFIG.ability.stages.filter((at) => s.charge >= at).length
      if (stage > s.stage) {
        s.stage = stage
        this.emit({ type: 'stage', ability: id, stage })
      }
      if (s.charge >= 1) s.phase = 'active'
      return
    }

    // The other ability's pose on the same hand is a clear switch, anything else gets a moment.
    this.unclear[id] += dt
    const other = id === 'blue' ? 'two' : 'point'
    if (hand?.gesture === other) this.endOrb(id, 'idle', 0)
    else if (this.unclear[id] > CONFIG.ability.lingerSeconds) this.endOrb(id, hand ? 'idle' : 'lost', hand ? undefined : 0)
  }

  private findHand(id: 'blue' | 'red', control: ControlFrame): HandIntent | null {
    const other = this[id === 'blue' ? 'red' : 'blue']
    const first = PREFERRED[id]
    const order: Side[] = [first, first === 'left' ? 'right' : 'left']
    for (const side of order) {
      const hand = control[side]
      if (!hand || hand.gesture !== POSE[id] || other.side === side) continue
      if (CONFIG.ability.strictHandedness && side !== first && control[first]) continue
      return hand
    }
    return null
  }

  private follow(s: { x: number; y: number; proximity: number }, hand: HandIntent) {
    s.x = hand.x
    s.y = hand.y
    s.proximity = hand.proximity
  }

  private endOrb(id: 'blue' | 'red', reason: 'cancel' | 'idle' | 'lost' | null, cooldown?: number) {
    const s = this[id]
    const seconds = cooldown ?? CONFIG.ability.cooldownSeconds[id]
    Object.assign(s, {
      side: null, charge: 0, stage: 0, phase: seconds > 0 ? 'cooldown' : 'ready', cooldown: seconds, cooldownTotal: seconds || 1,
    })
    if (reason) this.emit({ type: 'end', ability: id, reason })
  }

  // ── Hollow Purple ───────────────────────────────────────────────────────────────────────────

  private updateCombine(control: ControlFrame, dt: number) {
    const { combineDistance, combineHoldSeconds, combineMinCharge } = CONFIG.ability
    const armed =
      this.purple.cooldown === 0 && !!this.blue.side && !!this.red.side &&
      this.blue.charge >= combineMinCharge && this.red.charge >= combineMinCharge
    const near = armed && control.apart !== null && control.apart < combineDistance
    this.nearFor = near ? this.nearFor + dt : 0
    if (this.nearFor < combineHoldSeconds) return

    this.nearFor = 0
    this.oneLostFor = this.bothLostFor = this.fistFor = 0
    Object.assign(this.purple, { phase: 'combining', progress: 0, charge: 0 })
    this.followBoth(control, true)
    this.emit({ type: 'combine' })
  }

  private followBoth(control: ControlFrame, snap = false) {
    const { left, right } = control
    if (left && right) {
      const p = this.purple
      const x = (left.x + right.x) / 2, y = (left.y + right.y) / 2
      Object.assign(p, { x, y, proximity: (left.proximity + right.proximity) / 2 })
      if (snap || p.phase === 'combining') {
        for (const s of [this.blue, this.red]) {
          const hand = s.side && control[s.side]
          if (hand) this.follow(s, hand)
        }
      }
    }
  }

  private updateFusion(control: ControlFrame, dt: number) {
    const p = this.purple
    const { left, right, apart } = control
    const hands = [left, right].filter((h): h is HandIntent => !!h)

    this.oneLostFor = hands.length === 1 ? this.oneLostFor + dt : 0
    this.bothLostFor = hands.length === 0 ? this.bothLostFor + dt : 0
    this.followBoth(control)

    // A thrust reshapes the hands, so it is judged before any pose.
    if (p.phase === 'ready' && this.pushed(hands)) {
      Object.assign(p, { phase: 'released', releasedFor: 0 })
      this.endOrb('blue', null, CONFIG.ability.releaseSeconds)
      this.endOrb('red', null, CONFIG.ability.releaseSeconds)
      this.emit({ type: 'release', ability: 'purple' })
      return
    }

    const thrusting = hands.some((h) => h.push > 0.6)
    // Overlapping hands can hide a finger and look like a fist, so cancelling takes a real hold.
    this.fistFor = !thrusting && hands.some((h) => h.gesture === 'fist') ? this.fistFor + dt : 0
    if (this.fistFor > CONFIG.ability.fusionFistSeconds) return this.endFusion('cancel')
    if (!thrusting && hands.length > 0 && hands.every((h) => h.gesture === 'open')) return this.endFusion('idle')
    if (this.bothLostFor > CONFIG.ability.bothHandsLostSeconds || this.oneLostFor > CONFIG.ability.oneHandLostSeconds) {
      return this.endFusion('lost')
    }
    if (apart !== null && apart > CONFIG.ability.splitDistance) {
      if (p.phase === 'combining') {
        Object.assign(p, { phase: 'locked', progress: 0 })
        this.emit({ type: 'split' })
        return
      }
      return this.endFusion('idle')
    }

    if (p.phase === 'combining') {
      p.progress = Math.min(1, p.progress + dt / CONFIG.ability.combineSeconds)
      if (p.progress >= 1) {
        p.phase = 'charging'
        this.emit({ type: 'fused' })
      }
    } else if (p.phase === 'charging') {
      p.charge = Math.min(1, p.charge + (dt / CONFIG.ability.chargeSeconds.purple) * lerp(0.85, 1.25, p.proximity))
      if (p.charge >= 1) {
        p.phase = 'ready'
        this.emit({ type: 'charged' })
      }
    }
  }

  private pushed(hands: HandIntent[]) {
    if (hands.length === 2) {
      const [a, b] = hands
      return (a.push + b.push) / 2 >= 1 && Math.min(a.push, b.push) >= 0.5
    }
    // One hand hidden behind the other: ask for a slightly clearer thrust.
    return hands.length === 1 && hands[0].push >= 1.2
  }

  private endFusion(reason: 'cancel' | 'idle' | 'lost') {
    Object.assign(this.purple, { phase: 'locked', progress: 0, charge: 0, cooldown: 1, cooldownTotal: 1 })
    this.endOrb('blue', null)
    this.endOrb('red', null)
    this.emit({ type: 'end', ability: 'purple', reason })
  }

  private updateReleased(dt: number) {
    const p = this.purple
    p.releasedFor += dt
    if (p.releasedFor < CONFIG.ability.releaseSeconds) return
    const cooldown = CONFIG.ability.cooldownSeconds.purple
    Object.assign(p, { phase: 'locked', progress: 0, charge: 0, cooldown, cooldownTotal: cooldown })
    this.emit({ type: 'relock' })
  }
}
