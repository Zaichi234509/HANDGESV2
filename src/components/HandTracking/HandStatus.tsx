import { GESTURE_LABEL, useGestureRecognition } from '../../hooks/useGestureRecognition'
import { HandGlyph } from '../UI/HandGlyph'

const TINT = { point: 'text-blue-tech', two: 'text-red-tech', none: 'text-paper', fist: 'text-paper', open: 'text-paper' }

/** What the recogniser currently reads from each hand, as a pictogram. Never landmark data. */
export function HandStatus({ side }: { side: 'left' | 'right' }) {
  const gesture = useGestureRecognition()[side]
  const label = gesture === null ? 'Not in view' : GESTURE_LABEL[gesture]
  return (
    <div className={`legible flex w-24 flex-col items-center gap-1 text-center text-sm transition-opacity ${gesture === null ? 'opacity-45' : ''}`}>
      <HandGlyph gesture={gesture ?? 'none'} side={side} className={`h-9 sm:h-11 ${gesture ? TINT[gesture] : 'text-mute'}`} />
      <span className="sr-only">{side} hand: </span>
      <span className="text-mute">{label}</span>
    </div>
  )
}
