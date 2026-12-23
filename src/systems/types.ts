export interface Vec3 {
  x: number
  y: number
  z: number
}

export type Side = 'left' | 'right'
export type Facing = 'user' | 'environment'
export type Gesture = 'none' | 'point' | 'two' | 'fist' | 'open'

/** One hand exactly as the model reported it. */
export interface RawHand {
  /** The person's anatomical hand (the camera frame is never mirrored before inference). */
  side: Side
  score: number
  /** 21 points, normalised to the image. */
  landmarks: Vec3[]
  /** 21 points in metres, origin at the hand's centre. */
  world: Vec3[]
}

export interface HandFrame {
  /** Milliseconds, monotonic. */
  t: number
  /** Image width / height. */
  aspect: number
  hands: RawHand[]
  inferenceMs: number
}

export interface FingerScores {
  thumb: number
  index: number
  middle: number
  ring: number
  pinky: number
}

/**
 * What the ability system is allowed to know about a hand.
 * Produced by gesture recognition or by the no-camera demo; the ability system can't tell which.
 */
export interface HandIntent {
  side: Side
  gesture: Gesture
  /** Where the orb should sit. Screen space, 0..1, already mirrored for selfie cameras, y down. */
  x: number
  y: number
  /** 0 = arm's length away, 1 = close to the camera. */
  proximity: number
  /** Forward thrust, 1 = deliberate push. */
  push: number
}

export interface ControlFrame {
  left: HandIntent | null
  right: HandIntent | null
  /** Distance between the two orb anchors in palm lengths; null unless both hands are visible. */
  apart: number | null
}

export const EMPTY_CONTROL: ControlFrame = { left: null, right: null, apart: null }
