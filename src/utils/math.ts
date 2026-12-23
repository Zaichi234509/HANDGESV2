export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Linear 0..1 ramp between two edges; edges may be reversed. */
export const ramp = (v: number, from: number, to: number) => clamp((v - from) / (to - from))
export const smooth = (t: number) => t * t * (3 - 2 * t)
/** Frame-rate independent approach factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
