import { useStore } from '../state/store'
import type { Gesture } from '../systems/types'

export const GESTURE_LABEL: Record<Gesture, string> = {
  none: 'No gesture',
  point: 'One finger',
  two: 'Two fingers',
  fist: 'Fist',
  open: 'Open palm',
}

/** The debounced gesture of each hand, or null when that hand is out of view. */
export function useGestureRecognition() {
  const left = useStore((s) => s.view.left)
  const right = useStore((s) => s.view.right)
  return { left, right, hands: Number(left !== null) + Number(right !== null) }
}
