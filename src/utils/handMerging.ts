import type { RawHand } from '../systems/types'

function center(hand: RawHand, aspect: number): { x: number; y: number } {
  let x = 0, y = 0
  for (const p of hand.landmarks) {
    x += (p.x * aspect) / hand.landmarks.length
    y += p.y / hand.landmarks.length
  }
  return { x, y }
}

function handSize(hand: RawHand, aspect: number): number {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const p of hand.landmarks) {
    const x = p.x * aspect
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  return Math.max(maxX - minX, maxY - minY, 0.001)
}

/** Compare shapes after removing translation, optionally mirroring one hand. */
function shapeDifference(a: RawHand, b: RawHand, aspect: number, mirror: boolean): number {
  const ca = center(a, aspect), cb = center(b, aspect)
  let difference = 0
  for (let i = 0; i < a.landmarks.length; i++) {
    const p = a.landmarks[i], q = b.landmarks[i]
    const ax = (p.x * aspect - ca.x) * (mirror ? -1 : 1)
    const ay = p.y - ca.y
    const bx = q.x * aspect - cb.x
    const by = q.y - cb.y
    difference += Math.hypot(ax - bx, ay - by)
  }
  return difference / a.landmarks.length
}

/**
 * Compare two detections in image space. A duplicate from a cropped pass has almost the same
 * landmarks as the full-frame detection; two different hands do not, even when they touch.
 */
export function isSameHand(a: RawHand, b: RawHand, aspect: number): boolean {
  if (a.landmarks.length === 0 || a.landmarks.length !== b.landmarks.length) return false
  const size = Math.max(handSize(a, aspect), handSize(b, aspect))
  const ca = center(a, aspect), cb = center(b, aspect)
  const separation = Math.hypot(ca.x - cb.x, ca.y - cb.y)
  if (separation > size * 0.3) return false
  if (shapeDifference(a, b, aspect, false) < size * 0.18) return true
  // MediaPipe can occasionally change handedness between passes. Allow a mirrored match only
  // when the centres are nearly identical, so two adjacent hands cannot be collapsed.
  return separation < size * 0.12 && shapeDifference(a, b, aspect, true) < size * 0.18
}

/** Keep distinct hands, prefer the higher-confidence detection when the same hand appears twice. */
export function dedupeHands(hands: RawHand[], aspect: number): RawHand[] {
  const unique: RawHand[] = []
  for (const hand of hands) {
    if (hand.landmarks.length !== 21 || hand.world.length !== 21) continue
    const duplicate = unique.findIndex((other) => isSameHand(hand, other, aspect))
    if (duplicate === -1) unique.push(hand)
    else if (hand.score > unique[duplicate].score) unique[duplicate] = hand
  }
  return unique.slice(0, 2)
}
