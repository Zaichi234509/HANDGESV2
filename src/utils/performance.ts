export type Tier = 'low' | 'medium' | 'high'
export type QualitySetting = 'auto' | Tier

export interface QualityProfile {
  maxDpr: number
  /** Instance counts per orb. */
  particles: number
  bolts: number
  debris: number
  dust: number
  /** Samples taken through each orb's volume. */
  volumeSteps: number
  bloomLevels: number
  msaa: number
  reflections: boolean
  mistLayers: number
}

export const QUALITY: Record<Tier, QualityProfile> = {
  low: { maxDpr: 1, particles: 90, bolts: 5, debris: 10, dust: 120, volumeSteps: 7, bloomLevels: 5, msaa: 0, reflections: false, mistLayers: 2 },
  medium: { maxDpr: 1.5, particles: 220, bolts: 9, debris: 22, dust: 260, volumeSteps: 9, bloomLevels: 6, msaa: 0, reflections: true, mistLayers: 3 },
  high: { maxDpr: 2, particles: 420, bolts: 14, debris: 40, dust: 500, volumeSteps: 16, bloomLevels: 7, msaa: 4, reflections: true, mistLayers: 5 },
}

/** Buffers are allocated once at the largest size; tiers only change how much is drawn. */
export const MAX = QUALITY.high

const ORDER: Tier[] = ['low', 'medium', 'high']
export const stepTier = (tier: Tier, by: 1 | -1): Tier => ORDER[Math.min(2, Math.max(0, ORDER.indexOf(tier) + by))]

/** A first guess; the frame-rate monitor corrects it within seconds. */
export function guessTier(): Tier {
  const cores = navigator.hardwareConcurrency ?? 4
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4
  if (cores <= 2 || memory <= 2) return 'low'
  if (matchMedia('(pointer: coarse)').matches) return cores >= 6 ? 'medium' : 'low'
  return cores >= 8 ? 'high' : 'medium'
}

export function supportsWebGL2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}
