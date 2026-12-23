import type { Gesture } from '../../systems/types'

const RAISED: Record<Gesture, boolean[]> = {
  none: [false, false, false, false],
  fist: [false, false, false, false],
  point: [true, false, false, false],
  two: [true, true, false, false],
  open: [true, true, true, true],
}
const LENGTH = [19, 22, 20, 15]

/** A hand drawn from its gesture. Shown palm-out, thumb toward the middle of the screen. */
export function HandGlyph({ gesture, side = 'right', className }: { gesture: Gesture; side?: 'left' | 'right'; className?: string }) {
  const raised = RAISED[gesture]
  return (
    <svg viewBox="0 0 48 56" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <g transform={side === 'right' ? 'matrix(-1 0 0 1 48 0)' : undefined}>
        <path d="M37 30v9c0 8-5 13-12.5 13S12 48 11 42l-1-12" />
        {raised.map((up, i) => {
          const x = 33.5 - i * 7.2
          const top = up ? 31 - LENGTH[i] : 26
          return <path key={i} d={`M${x - 3.2} 32V${top + 2}a3.2 3.2 0 0 1 6.4 0V32`} fill={up ? 'currentColor' : 'none'} fillOpacity={0.35} />
        })}
        {gesture === 'open' ? <path d="M37 40c4-2 7-6 8-10" /> : <path d="M37 37c-3 3-8 4-13 3" />}
      </g>
    </svg>
  )
}
