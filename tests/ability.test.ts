import { beforeEach, describe, expect, it } from 'vitest'
import { AbilityManager, type AbilityEvent } from '../src/systems/AbilityManager'
import { GestureRecognitionSystem } from '../src/systems/GestureRecognitionSystem'
import type { RawHand } from '../src/systems/types'
import { frame, hand } from './helpers'

/** Runs the real chain: model output → recognition → abilities. */
let sys: GestureRecognitionSystem
let abilities: AbilityManager
let events: AbilityEvent[]
let t: number

beforeEach(() => {
  sys = new GestureRecognitionSystem()
  abilities = new AbilityManager()
  events = []
  t = 0
  abilities.on((e) => events.push(e))
})

function play(seconds: number, scene: (k: number) => RawHand[]) {
  const end = t + seconds * 1000
  const start = t
  for (; t < end; t += 33) {
    sys.update(frame(t, scene((t - start) / (end - start))))
    abilities.update(sys.control, 0.0165)
    abilities.update(sys.control, 0.0165)
  }
}
const types = () => events.map((e) => ('ability' in e ? `${e.type}:${e.ability}` : e.type))

const both = (gap: number, scale = 1.9, l: 'point' | 'open' | 'fist' = 'point', r: 'two' | 'open' | 'fist' = 'two') => [
  hand(r, 'right', 0.5 - gap / 2, 0.5, scale),
  hand(l, 'left', 0.5 + gap / 2, 0.5, scale),
]

describe('Blue and Red', () => {
  it('one finger activates Blue, and only Blue', () => {
    play(0.6, () => [hand('point', 'left', 0.6, 0.5)])
    expect(types()).toEqual(['activate:blue'])
    expect(abilities.blue.phase).toBe('charging')
    expect(abilities.red.phase).toBe('ready')
  })

  it('two fingers activate Red, and only Red', () => {
    play(0.6, () => [hand('two', 'right', 0.4, 0.5)])
    expect(types()).toEqual(['activate:red'])
  })

  it('walks through four charge stages', () => {
    play(5, () => [hand('two', 'right', 0.4, 0.5)])
    expect(events.filter((e) => e.type === 'stage').map((e) => 'stage' in e && e.stage)).toEqual([2, 3, 4])
    expect(abilities.red.phase).toBe('active')
  })

  it('charges faster with the hand closer to the camera', () => {
    play(1.5, () => [hand('point', 'left', 0.6, 0.5, 1.3)])
    const far = abilities.blue.charge
    abilities.reset(); sys.reset()
    play(1.5, () => [hand('point', 'left', 0.6, 0.5, 3.4)])
    expect(abilities.blue.charge).toBeGreaterThan(far * 1.2)
  })

  it('a fist cancels, then the ability cools down', () => {
    play(1, () => [hand('point', 'left', 0.6, 0.5)])
    play(0.5, () => [hand('fist', 'left', 0.6, 0.5)])
    expect(types()).toContain('end:blue')
    expect(abilities.blue.phase).toBe('cooldown')
    play(1.2, () => [])
    expect(abilities.blue.phase).toBe('ready')
  })

  it('switching from one to two fingers swaps Blue for Red', () => {
    play(1, () => [hand('point', 'right', 0.5, 0.5)])
    play(0.6, () => [hand('two', 'right', 0.5, 0.5)])
    expect(types().filter((e) => !e.startsWith('stage'))).toEqual(['activate:blue', 'end:blue', 'activate:red'])
  })

  it('never activates from an open palm, a fist, or a hand flickering between poses', () => {
    play(3, () => [hand('open', 'left', 0.7, 0.5), hand('fist', 'right', 0.3, 0.5)])
    const poses = ['point', 'open', 'two', 'fist'] as const
    let n = 0
    play(3, () => [hand(poses[n++ % 4], 'right', 0.5, 0.5)])
    expect(events).toEqual([])
  })
})

describe('Hollow Purple', () => {
  const charge = () => {
    play(1.2, () => both(0.5))
    play(0.6, (k) => both(0.5 - 0.27 * k))
    play(3.6, () => both(0.23))
  }

  it('stays locked while the hands are apart', () => {
    play(4, () => both(0.5))
    expect(abilities.purple.phase).toBe('locked')
    expect(abilities.blue.phase).toBe('active')
    expect(abilities.red.phase).toBe('active')
  })

  it('combines, fuses, charges, releases and relocks', () => {
    charge()
    expect(types()).toContain('fused')
    expect(abilities.purple.phase).toBe('charging')
    play(4, () => both(0.23))
    expect(abilities.purple.phase).toBe('ready')
    play(1, () => both(0.23))
    expect(abilities.purple.phase).toBe('ready') // holds until the push
    play(0.4, (k) => both(0.23, 1.9 * (1 + 0.45 * k)))
    expect(abilities.purple.phase).toBe('released')
    play(5, () => [])
    expect(abilities.purple.phase).toBe('locked')
    expect(abilities.purple.cooldown).toBeGreaterThan(0)
    expect(types().filter((e) => e === 'release:purple')).toHaveLength(1)
  })

  it('does not fire if pushed before it is ready', () => {
    charge()
    play(0.4, (k) => both(0.23, 1.9 * (1 + 0.45 * k)))
    expect(types()).not.toContain('release:purple')
  })

  it('works with the hands swapped', () => {
    play(1.2, () => [hand('point', 'right', 0.25, 0.5), hand('two', 'left', 0.75, 0.5)])
    play(0.8, () => [hand('point', 'right', 0.38, 0.5), hand('two', 'left', 0.62, 0.5)])
    expect(abilities.purple.phase).toBe('combining')
  })

  it('pulling apart mid-combination gives Blue and Red back', () => {
    play(1.2, () => both(0.5))
    play(0.9, () => both(0.23))
    expect(abilities.purple.phase).toBe('combining')
    play(0.5, () => both(0.6))
    expect(abilities.purple.phase).toBe('locked')
    expect(abilities.blue.side).toBe('left')
    expect(abilities.red.side).toBe('right')
  })

  it('survives one hand being hidden behind the other', () => {
    charge()
    play(1.5, () => [hand('two', 'right', 0.5, 0.5)])
    expect(abilities.fusing).toBe(true)
  })

  it('cancels on a fist and ends when both hands leave', () => {
    charge()
    play(0.9, () => both(0.23, 1.9, 'fist'))
    expect(events.at(-1)).toEqual({ type: 'end', ability: 'purple', reason: 'cancel' })

    abilities.reset(); sys.reset(); events.length = 0
    play(1.2, () => [])
    charge()
    play(1.5, () => [])
    expect(events.at(-1)).toEqual({ type: 'end', ability: 'purple', reason: 'lost' })
  })
})
