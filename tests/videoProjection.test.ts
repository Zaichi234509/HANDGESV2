import { describe, expect, it } from 'vitest'
import { projectVideoPoint } from '../src/utils/videoProjection'

describe('video cover projection', () => {
  it('leaves a matching aspect ratio untouched', () => {
    expect(projectVideoPoint(0.2, 0.7, 16 / 9, 16 / 9)).toEqual({ x: 0.2, y: 0.7 })
  })

  it('crops the top and bottom of a taller video', () => {
    const point = projectVideoPoint(0.5, 0.25, 4 / 3, 16 / 9)
    expect(point.x).toBeCloseTo(0.5)
    expect(point.y).toBeCloseTo(1 / 6)
  })

  it('crops the sides of a wider video', () => {
    const point = projectVideoPoint(0.5, 0.4, 16 / 9, 9 / 16)
    expect(point.x).toBeCloseTo(0.5)
    expect(point.y).toBeCloseTo(0.4)
  })

  it('falls back safely when video metadata is unavailable', () => {
    expect(projectVideoPoint(0.3, 0.6, 0, 16 / 9)).toEqual({ x: 0.3, y: 0.6 })
  })
})
