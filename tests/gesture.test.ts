import { describe, expect, it } from 'vitest'
import { GestureRecognitionSystem } from '../src/systems/GestureRecognitionSystem'
import type { RawHand } from '../src/systems/types'
import { bestPose, fingerScores, handScale, poseConfidence } from '../src/utils/gestureDetection'
import { CONFIG } from '../src/config'
import { ASPECT, fixtures, frame, hand } from './helpers'

const v = ([x, y, z]: [number, number, number]) => ({ x, y, z })

describe('pose classification on real photographs', () => {
  it.each(fixtures.map((f, i) => [i, f.gesture, f] as const))('photo %i is %s', (_i, gesture, f) => {
    const best = bestPose(poseConfidence(fingerScores(f.world.map(v))))
    expect(best.gesture).toBe(gesture)
    expect(best.confidence).toBeGreaterThan(CONFIG.gesture.enter)
  })

  it('rejects one finger plus a raised thumb', () => {
    const conf = poseConfidence({ thumb: 1, index: 1, middle: 0, ring: 0, pinky: 0 })
    expect(conf.point).toBeLessThan(CONFIG.gesture.enter)
  })

  it('rejects three fingers', () => {
    const best = bestPose(poseConfidence({ thumb: 0, index: 1, middle: 1, ring: 1, pinky: 0 }))
    expect(best.confidence).toBeLessThan(CONFIG.gesture.enter)
  })

  it('measures scale independently of tilt', () => {
    const h = hand('point', 'right', 0.5, 0.5, 2)
    expect(handScale(h.landmarks, h.world, ASPECT)).toBeCloseTo(2, 3)
  })
})

/** Feed a scene at 30 fps. */
function play(sys: GestureRecognitionSystem, from: number, ms: number, scene: (t: number, k: number) => RawHand[]) {
  for (let t = from; t <= from + ms; t += 33) sys.update(frame(t, scene(t, (t - from) / ms)))
  return from + ms + 33
}

describe('GestureRecognitionSystem', () => {
  it('needs the pose to be held', () => {
    const sys = new GestureRecognitionSystem()
    let t = play(sys, 0, 100, () => [hand('point', 'right', 0.4, 0.5)])
    expect(sys.control.right?.gesture).toBe('none')
    t = play(sys, t, 200, () => [hand('point', 'right', 0.4, 0.5)])
    expect(sys.control.right?.gesture).toBe('point')
    expect(sys.control.left).toBeNull()
  })

  it('ignores a one-frame misread', () => {
    const sys = new GestureRecognitionSystem()
    const t = play(sys, 0, 400, () => [hand('point', 'right', 0.4, 0.5)])
    sys.update(frame(t, [hand('fist', 'right', 0.4, 0.5)]))
    expect(sys.control.right?.gesture).toBe('point')
  })

  it('mirrors x for the selfie camera only', () => {
    const sys = new GestureRecognitionSystem()
    play(sys, 0, 300, () => [hand('open', 'right', 0.2, 0.5)])
    expect(sys.control.right!.x).toBeGreaterThan(0.6)
    sys.facing = 'environment'
    play(sys, 400, 300, () => [hand('open', 'right', 0.2, 0.5)])
    expect(sys.control.right!.x).toBeLessThan(0.4)
  })

  it('tracks two hands at once and measures their distance', () => {
    const sys = new GestureRecognitionSystem()
    play(sys, 0, 500, () => [hand('two', 'right', 0.25, 0.5), hand('point', 'left', 0.75, 0.5)])
    expect(sys.control.left?.gesture).toBe('point')
    expect(sys.control.right?.gesture).toBe('two')
    expect(sys.control.apart!).toBeGreaterThan(3)
  })

  it('keeps hands apart when the model gives both the same label', () => {
    const sys = new GestureRecognitionSystem()
    play(sys, 0, 500, () => {
      const l = hand('point', 'left', 0.75, 0.5)
      return [{ ...l, side: 'right' }, hand('two', 'right', 0.25, 0.5)]
    })
    expect(sys.control.left?.gesture).toBe('point')
    expect(sys.control.right?.gesture).toBe('two')
  })

  it('keeps a low-confidence second hand when the hands are close', () => {
    const sys = new GestureRecognitionSystem()
    play(sys, 0, 500, () => [
      hand('point', 'left', 0.43, 0.5),
      { ...hand('two', 'right', 0.57, 0.5), score: 0.11 },
    ])
    expect(sys.handCount).toBe(2)
    expect(sys.control.left?.gesture).toBe('point')
    expect(sys.control.right?.gesture).toBe('two')
  })

  it('collapses a hand detected twice', () => {
    const sys = new GestureRecognitionSystem()
    play(sys, 0, 300, () => [hand('open', 'right', 0.5, 0.5), hand('open', 'left', 0.505, 0.5)])
    expect(sys.handCount).toBe(1)
  })

  it('survives a short dropout, forgets after a long one', () => {
    const sys = new GestureRecognitionSystem()
    let t = play(sys, 0, 400, () => [hand('point', 'right', 0.5, 0.5)])
    t = play(sys, t, 150, () => [])
    expect(sys.control.right?.gesture).toBe('point')
    play(sys, t, 300, () => [])
    expect(sys.control.right).toBeNull()
  })

  it('reads a thrust as a push, but not a slow approach or sideways motion', () => {
    const peak = (ms: number, scene: (k: number) => RawHand[]) => {
      const sys = new GestureRecognitionSystem()
      let max = 0
      let t = play(sys, 0, 500, () => scene(0))
      for (const from = t; t <= from + ms; t += 33) {
        sys.update(frame(t, scene((t - from) / ms)))
        max = Math.max(max, sys.control.right!.push)
      }
      return max
    }
    expect(peak(350, (k) => [hand('two', 'right', 0.4, 0.5, 1.8 * (1 + 0.45 * k))])).toBeGreaterThan(1)
    expect(peak(2500, (k) => [hand('two', 'right', 0.4, 0.5, 1.8 * (1 + 0.45 * k))])).toBeLessThan(0.7)
    expect(peak(300, (k) => [hand('two', 'right', 0.2 + 0.5 * k, 0.5)])).toBeLessThan(0.3)
  })
})
