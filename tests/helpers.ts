import raw from './fixtures/hands.json'
import type { Gesture, HandFrame, RawHand, Side, Vec3 } from '../src/systems/types'

type P = [number, number, number]
interface Fixture { gesture: Exclude<Gesture, 'none'>; side: Side; score: number; aspect: number; landmarks: P[]; world: P[] }

/** MediaPipe Hand Landmarker output recorded from 17 photographs of real hands. */
export const fixtures = raw as unknown as Fixture[]
export const ASPECT = 4 / 3

const v = ([x, y, z]: P): Vec3 => ({ x, y, z })

/**
 * Place a recorded hand in a 4:3 frame: centred at (x, y), `scale` image heights per metre,
 * mirrored if the requested side differs from the recorded one.
 */
export function hand(gesture: Gesture, side: Side, x: number, y: number, scale = 1.9, sample = 0): RawHand {
  const options = fixtures.filter((f) => f.gesture === gesture)
  const f = options[sample % options.length]
  const flip = f.side === side ? 1 : -1
  const world = f.world.map(v).map((p) => ({ ...p, x: p.x * flip }))
  const landmarks = world.map((p) => ({ x: x + (p.x * scale) / ASPECT, y: y + p.y * scale, z: p.z }))
  return { side, score: f.score, landmarks, world }
}

export const frame = (t: number, hands: RawHand[]): HandFrame => ({ t, aspect: ASPECT, hands, inferenceMs: 0 })
