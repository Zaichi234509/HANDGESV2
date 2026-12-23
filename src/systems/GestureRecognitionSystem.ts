import { CONFIG } from '../config'
import { bestPose, dist, fingerScores, handScale, LM, poseConfidence } from '../utils/gestureDetection'
import { HandSmoother } from '../utils/handSmoothing'
import { clamp, damp, ramp } from '../utils/math'
import type { ControlFrame, Facing, FingerScores, Gesture, HandFrame, HandIntent, RawHand, Side, Vec3 } from './types'

/** Everything known about one hand. Only the developer overlay reads the raw fields. */
export interface HandTrack {
  side: Side
  landmarks: Vec3[]
  fingers: FingerScores
  /** This frame's best guess, before any hold time is applied. */
  candidate: Gesture
  confidence: number
  /** The debounced gesture. */
  gesture: Gesture
  scale: number
  palm: number
  center: { x: number; y: number }
  anchor: { x: number; y: number }
  push: number
}

const DEFAULT_PALM_METRES = 0.095

class HandSlot {
  track: HandTrack | null = null
  lastSeen = -Infinity
  private smoother = new HandSmoother()
  private candidateSince = 0
  private unsureSince: number | null = null
  private scales: { t: number; v: number }[] = []

  constructor(readonly side: Side) {}

  clear() {
    this.track = null
    this.smoother.reset()
    this.unsureSince = null
    this.scales = []
  }

  update(raw: RawHand, t: number, aspect: number) {
    const rawScale = handScale(raw.landmarks, raw.world, aspect)
    const landmarks = this.smoother.filter(raw.landmarks, t, rawScale * DEFAULT_PALM_METRES)
    const fingers = fingerScores(raw.world)
    const conf = poseConfidence(fingers)
    const best = bestPose(conf)
    // Time-based so a 10 fps phone and a 60 fps desktop feel the same thrust.
    const scale = this.track ? this.track.scale + (rawScale - this.track.scale) * damp(26, (t - this.lastSeen) / 1000) : rawScale
    const palm = scale * DEFAULT_PALM_METRES

    const prev = this.track
    const candidate = best.confidence >= CONFIG.gesture.enter ? best.gesture : 'none'
    if (!prev || prev.candidate !== candidate) this.candidateSince = t

    let gesture: Gesture = prev?.gesture ?? 'none'
    if (candidate !== 'none' && candidate !== gesture) {
      if (t - this.candidateSince >= CONFIG.gesture.holdMs[candidate]) gesture = candidate
    }
    // Hysteresis: the current pose survives until it has been unconvincing for a while.
    if (gesture !== 'none' && conf[gesture] < CONFIG.gesture.exit) {
      this.unsureSince ??= t
      if (t - this.unsureSince > CONFIG.gesture.releaseMs) gesture = 'none'
    } else {
      this.unsureSince = null
    }

    const center = { x: 0, y: 0 }
    for (const i of [LM.wrist, LM.indexMcp, LM.middleMcp, LM.ringMcp, LM.pinkyMcp]) {
      center.x += landmarks[i].x / 5
      center.y += landmarks[i].y / 5
    }

    this.track = {
      side: this.side,
      landmarks,
      fingers,
      candidate: best.gesture,
      confidence: best.confidence,
      gesture,
      scale,
      palm,
      center,
      anchor: orbAnchor(landmarks, gesture, aspect, palm, center),
      push: this.measurePush(scale, t),
    }
    this.lastSeen = t
  }

  private measurePush(scale: number, t: number) {
    const { windowMs, threshold } = CONFIG.gesture.push
    this.scales.push({ t, v: Math.log(scale) })
    while (this.scales.length > 1 && t - this.scales[0].t > windowMs) this.scales.shift()
    if (this.scales.length < 3) return 0
    let min = Infinity
    for (const s of this.scales) min = Math.min(min, s.v)
    return clamp((Math.log(scale) - min) / threshold, 0, 2)
  }
}

/** The orb floats just past the fingertip(s), or over the palm when no finger leads. */
function orbAnchor(lm: Vec3[], gesture: Gesture, aspect: number, palm: number, center: { x: number; y: number }) {
  if (gesture !== 'point' && gesture !== 'two') return { x: center.x, y: center.y - palm * 0.9 }
  const two = gesture === 'two'
  const tip = lm[LM.indexTip], tip2 = lm[LM.middleTip], base = lm[LM.indexMcp], base2 = lm[LM.middleMcp]
  const tx = two ? (tip.x + tip2.x) / 2 : tip.x
  const ty = two ? (tip.y + tip2.y) / 2 : tip.y
  const dx = (tx - (two ? (base.x + base2.x) / 2 : base.x)) * aspect
  const dy = ty - (two ? (base.y + base2.y) / 2 : base.y)
  // Normalising by the palm rather than the finger keeps the offset short when pointing at the lens.
  const len = Math.max(Math.hypot(dx, dy), palm * 0.6)
  return { x: tx + ((dx / len) * palm * 0.45) / aspect, y: ty + (dy / len) * palm * 0.45 }
}

/**
 * Turns raw detections into two persistent, debounced hands.
 * Knows nothing about abilities or rendering.
 */
export class GestureRecognitionSystem {
  facing: Facing = 'user'
  readonly slots = { left: new HandSlot('left'), right: new HandSlot('right') }
  control: ControlFrame = { left: null, right: null, apart: null }

  reset() {
    this.slots.left.clear()
    this.slots.right.clear()
    this.control = { left: null, right: null, apart: null }
  }

  get handCount() {
    return Number(!!this.slots.left.track) + Number(!!this.slots.right.track)
  }

  update(frame: HandFrame): ControlFrame {
    for (const [slot, hand] of this.assign(frame)) slot.update(hand, frame.t, frame.aspect)
    for (const slot of [this.slots.left, this.slots.right]) {
      if (slot.track && frame.t - slot.lastSeen > CONFIG.tracking.lostGraceMs) slot.clear()
    }

    const left = this.slots.left.track
    const right = this.slots.right.track
    let apart: number | null = null
    if (left && right) {
      const dx = (left.anchor.x - right.anchor.x) * frame.aspect
      const dy = left.anchor.y - right.anchor.y
      apart = Math.hypot(dx, dy) / ((left.palm + right.palm) / 2)
    }
    this.control = { left: this.intent(left), right: this.intent(right), apart }
    return this.control
  }

  private intent(track: HandTrack | null): HandIntent | null {
    if (!track) return null
    const { far, near } = CONFIG.gesture.proximity
    return {
      side: track.side,
      gesture: track.gesture,
      x: this.facing === 'user' ? 1 - track.anchor.x : track.anchor.x,
      y: track.anchor.y,
      proximity: ramp(Math.log(track.scale), Math.log(far), Math.log(near)),
      push: track.push,
    }
  }

  /** Match detections to slots by continuity first, by reported handedness second. */
  private assign(frame: HandFrame): [HandSlot, RawHand][] {
    const seen = dedupe(frame)
    const { left, right } = this.slots
    if (seen.length === 0) return []

    const cost = (slot: HandSlot, hand: RawHand) => {
      const mismatch = slot.side === hand.side ? 0 : 0.6 * hand.score
      if (!slot.track) return mismatch + 0.35
      const c = centerOf(hand)
      const moved = Math.hypot((c.x - slot.track.center.x) * frame.aspect, c.y - slot.track.center.y)
      return mismatch + moved / Math.max(slot.track.palm, 0.02) / 2
    }

    if (seen.length === 1) {
      const slot = cost(left, seen[0]) <= cost(right, seen[0]) ? left : right
      return [[slot, seen[0]]]
    }

    const [a, b] = seen
    let ab = cost(left, a) + cost(right, b)
    let ba = cost(left, b) + cost(right, a)
    if (!left.track && !right.track && a.side === b.side) {
      // Same label twice: assume uncrossed arms. In a selfie frame the right hand is on the left.
      const aIsLeftmost = centerOf(a).x < centerOf(b).x
      const aIsRightHand = this.facing === 'user' ? aIsLeftmost : !aIsLeftmost
      ab = aIsRightHand ? 1 : 0
      ba = 1 - ab
    }
    return ab <= ba ? [[left, a], [right, b]] : [[left, b], [right, a]]
  }
}

const centerOf = (hand: RawHand) => {
  const ids = [LM.wrist, LM.indexMcp, LM.middleMcp, LM.ringMcp, LM.pinkyMcp]
  let x = 0, y = 0
  for (const i of ids) {
    x += hand.landmarks[i].x / ids.length
    y += hand.landmarks[i].y / ids.length
  }
  return { x, y }
}

function dedupe(frame: HandFrame): RawHand[] {
  const hands = frame.hands.filter((h) => h.landmarks.length === 21 && h.world.length === 21)
  if (hands.length < 2) return hands
  const [a, b] = hands
  const ca = centerOf(a), cb = centerOf(b)
  const palm = handScale(a.landmarks, a.world, frame.aspect) * dist(a.world[LM.wrist], a.world[LM.middleMcp])
  const gap = Math.hypot((ca.x - cb.x) * frame.aspect, ca.y - cb.y) / Math.max(palm, 1e-4)
  if (gap < CONFIG.tracking.duplicateDistance) return [a.score >= b.score ? a : b]
  return [a, b]
}
