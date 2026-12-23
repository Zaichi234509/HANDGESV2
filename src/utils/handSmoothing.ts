import { CONFIG } from '../config'
import type { Vec3 } from '../systems/types'

const alpha = (cutoff: number, dt: number) => {
  const r = 2 * Math.PI * cutoff * dt
  return r / (r + 1)
}

/**
 * One Euro filter over a whole hand. Every landmark shares one adaptive cutoff driven by the
 * hand's overall speed, so the pose stays rigid instead of each joint lagging by its own amount.
 */
export class HandSmoother {
  private points: Vec3[] | null = null
  private speed = 0
  private lastT = 0

  reset() {
    this.points = null
    this.speed = 0
  }

  /** `size` is the hand's apparent size, so speed is measured in hand-lengths per second. */
  filter(raw: Vec3[], t: number, size: number): Vec3[] {
    const { minCutoff, beta, derivativeCutoff } = CONFIG.tracking.smoothing
    const prev = this.points
    const dt = (t - this.lastT) / 1000
    if (!prev || dt > 0.4) {
      this.points = raw.map((p) => ({ ...p }))
      this.speed = 0
      this.lastT = t
      return this.points
    }
    if (dt <= 0) return prev

    let sum = 0
    for (let i = 0; i < raw.length; i++) sum += Math.hypot(raw[i].x - prev[i].x, raw[i].y - prev[i].y)
    const speed = sum / raw.length / Math.max(size, 1e-4) / dt
    this.speed += (speed - this.speed) * alpha(derivativeCutoff, dt)

    const a = alpha(minCutoff + beta * this.speed, dt)
    this.points = raw.map((p, i) => ({
      x: prev[i].x + (p.x - prev[i].x) * a,
      y: prev[i].y + (p.y - prev[i].y) * a,
      z: prev[i].z + (p.z - prev[i].z) * a,
    }))
    this.lastT = t
    return this.points
  }
}
