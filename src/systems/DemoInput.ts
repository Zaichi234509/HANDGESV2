import { clamp, damp, lerp, smooth } from '../utils/math'
import type { AbilityId } from '../config'
import type { ControlFrame, Gesture, HandIntent, Side } from './types'

/**
 * Stand-in for hands when there is no camera. It drives the same ability rules through the same
 * ControlFrame, with the pointer as the hand and buttons or keys as the pose. It is a separate,
 * clearly labelled mode and never runs while the camera is on.
 */
export class DemoInput {
  /** 'attract' plays Blue and Red behind the start screen. */
  mode: 'attract' | 'manual' = 'attract'
  held: AbilityId | null = null
  private pointer = { x: 0.5, y: 0.45 }
  private smoothed = { x: 0.5, y: 0.45 }
  private proximity = 0.45
  private together = 0
  private heldFor = 0
  private pushFor = 0
  private fistFor = 0
  private clock = 0

  point(x: number, y: number) {
    this.pointer.x = clamp(x)
    this.pointer.y = clamp(y)
  }

  reach(delta: number) {
    this.proximity = clamp(this.proximity + delta)
  }

  hold(ability: AbilityId | null) {
    if (this.held && !ability) this.fistFor = 0.6
    this.held = ability
    this.together = 0
    this.heldFor = 0
    this.pushFor = 0
  }

  toggle(ability: AbilityId) {
    this.hold(this.held === ability ? null : ability)
  }

  push() {
    this.pushFor = 0.3
  }

  reset(mode: 'attract' | 'manual') {
    this.mode = mode
    this.hold(null)
    this.fistFor = 0
  }

  update(dt: number): ControlFrame {
    this.clock += dt
    if (this.mode === 'attract') {
      const t = this.clock * 0.55
      const swing = 0.255 + Math.sin(t * 0.7) * 0.02
      return {
        left: this.hand('left', 'point', 0.5 - swing, 0.4 + Math.sin(t) * 0.035, 0.42),
        right: this.hand('right', 'two', 0.5 + swing, 0.4 + Math.sin(t + 2.4) * 0.035, 0.42),
        apart: 6,
      }
    }

    const k = damp(16, dt)
    this.smoothed.x += (this.pointer.x - this.smoothed.x) * k
    this.smoothed.y += (this.pointer.y - this.smoothed.y) * k
    this.pushFor = Math.max(0, this.pushFor - dt)
    this.fistFor = Math.max(0, this.fistFor - dt)
    const { x, y } = this.smoothed

    if (this.fistFor > 0) {
      return { left: this.hand('left', 'fist', x, y), right: this.hand('right', 'fist', x, y), apart: 1.5 }
    }
    if (this.held === 'blue') return { left: this.hand('left', 'point', x, y), right: null, apart: null }
    if (this.held === 'red') return { left: null, right: this.hand('right', 'two', x, y), apart: null }
    if (this.held === 'purple') {
      this.heldFor += dt
      if (this.heldFor > 1.1) this.together = Math.min(1, this.together + dt / 0.9)
      const gap = lerp(0.24, 0.05, smooth(this.together))
      return {
        left: this.hand('left', 'point', x - gap, y),
        right: this.hand('right', 'two', x + gap, y),
        apart: lerp(6, 1.6, smooth(this.together)),
      }
    }
    return { left: null, right: null, apart: null }
  }

  private hand(side: Side, gesture: Gesture, x: number, y: number, proximity = this.proximity): HandIntent {
    return { side, gesture, x, y, proximity, push: this.pushFor > 0 ? 1.5 : 0 }
  }
}
