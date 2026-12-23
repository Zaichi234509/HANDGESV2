import { CONFIG } from '../config'
import type { FingerScores, Gesture, Vec3 } from '../systems/types'
import { ramp } from './math'

export const LM = { wrist: 0, thumbTip: 4, indexMcp: 5, indexTip: 8, middleMcp: 9, middleTip: 12, ringMcp: 13, pinkyMcp: 17 }

const FINGERS = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
} as const

export const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Angle in degrees between the bones a→b and c→d. */
function boneAngle(a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z
  const vx = d.x - c.x, vy = d.y - c.y, vz = d.z - c.z
  const cos = (ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) || 1)
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}

/**
 * How raised each finger is, 0..1.
 *
 * Uses the metric 3D landmarks, so tilting the hand or pointing at the lens doesn't matter.
 * Thresholds come from measurements on real photographs: raised fingers bend ≤ 59° in total and
 * reach ≥ 1.24× the knuckle distance; folded ones bend ≥ 79° and reach ≤ 1.04×.
 */
export function fingerScores(world: Vec3[]): FingerScores {
  const wrist = world[LM.wrist]
  const score = ([mcp, pip, dip, tip]: readonly number[]) => {
    const bend =
      boneAngle(world[mcp], world[pip], world[pip], world[dip]) + boneAngle(world[pip], world[dip], world[dip], world[tip])
    const reach = dist(world[tip], wrist) / (dist(world[pip], wrist) || 1)
    return 0.5 * ramp(bend, 88, 60) + 0.5 * ramp(reach, 1.02, 1.2)
  }

  const palm = dist(wrist, world[LM.middleMcp]) || 1
  const spread = dist(world[LM.thumbTip], world[LM.ringMcp]) / palm
  const thumbBend = boneAngle(world[1], world[2], world[2], world[3]) + boneAngle(world[2], world[3], world[3], world[4])

  return {
    thumb: ramp(spread, 0.74, 0.92) * ramp(thumbBend, 62, 40),
    index: score(FINGERS.index),
    middle: score(FINGERS.middle),
    ring: score(FINGERS.ring),
    pinky: score(FINGERS.pinky),
  }
}

export type PoseConfidence = Record<Exclude<Gesture, 'none'>, number>

/** Confidence for every pose. A pose is only as certain as its least certain finger. */
export function poseConfidence(f: FingerScores): PoseConfidence {
  const thumbFolded = CONFIG.gesture.strictThumb ? 1 - 0.6 * f.thumb : 1
  return {
    point: Math.min(f.index, 1 - f.middle, 1 - f.ring, 1 - f.pinky, thumbFolded),
    two: Math.min(f.index, f.middle, 1 - f.ring, 1 - f.pinky, thumbFolded),
    fist: Math.min(1 - f.index, 1 - f.middle, 1 - f.ring, 1 - f.pinky),
    open: Math.min(f.index, f.middle, f.ring, f.pinky),
  }
}

export function bestPose(conf: PoseConfidence): { gesture: Gesture; confidence: number } {
  let gesture: Gesture = 'none'
  let confidence = 0
  for (const key of ['point', 'two', 'fist', 'open'] as const) {
    if (conf[key] > confidence) {
      gesture = key
      confidence = conf[key]
    }
  }
  return { gesture, confidence }
}

/**
 * Apparent size in image heights per metre, which is inversely proportional to camera distance.
 * Comparing the image to the model's own metric reconstruction cancels out hand tilt and finger
 * pose, so only real movement toward the camera reads as "closer".
 */
export function handScale(landmarks: Vec3[], world: Vec3[], aspect: number): number {
  let ix = 0, iy = 0, wx = 0, wy = 0
  const n = landmarks.length
  for (let i = 0; i < n; i++) {
    ix += landmarks[i].x * aspect
    iy += landmarks[i].y
    wx += world[i].x
    wy += world[i].y
  }
  ix /= n; iy /= n; wx /= n; wy /= n
  let image = 0, metric = 0
  for (let i = 0; i < n; i++) {
    image += (landmarks[i].x * aspect - ix) ** 2 + (landmarks[i].y - iy) ** 2
    metric += (world[i].x - wx) ** 2 + (world[i].y - wy) ** 2
  }
  return Math.sqrt(image / Math.max(metric, 1e-8))
}
