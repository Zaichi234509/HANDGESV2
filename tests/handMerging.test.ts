import { describe, expect, it } from 'vitest'
import { dedupeHands } from '../src/utils/handMerging'
import { ASPECT, hand } from './helpers'

describe('hand detection merging', () => {
  it('keeps two distinct hands close together', () => {
    const hands = [hand('point', 'left', 0.43, 0.5), hand('two', 'right', 0.57, 0.5)]
    expect(dedupeHands(hands, ASPECT)).toHaveLength(2)
  })

  it('collapses mirrored duplicate detections', () => {
    const hands = [hand('open', 'right', 0.5, 0.5), hand('open', 'left', 0.505, 0.5)]
    expect(dedupeHands(hands, ASPECT)).toHaveLength(1)
  })

  it('keeps identical hand shapes in different positions', () => {
    const hands = [hand('point', 'left', 0.25, 0.5), hand('point', 'right', 0.75, 0.5)]
    expect(dedupeHands(hands, ASPECT)).toHaveLength(2)
  })
})
