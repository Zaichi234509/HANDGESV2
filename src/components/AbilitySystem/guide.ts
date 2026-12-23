import type { AppState } from '../../state/store'

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

/** One line telling the player what to do next. */
export function guide({ mode, camera, view }: Pick<AppState, 'mode' | 'camera' | 'view'>): string {
  const { blue, red, purple, left, right, canCombine } = view
  const demo = mode === 'demo'

  if (!demo) {
    if (camera === 'requesting') return 'Allow the camera to begin.'
    if (camera === 'loading') return 'Loading hand tracking. This takes a few seconds the first time.'
    if (camera !== 'running') return ''
  }

  switch (purple.phase) {
    case 'combining': return demo ? 'Fusing Blue and Red.' : 'Keep your hands close.'
    case 'charging': return demo ? 'Charging.' : 'Hold both hands steady to charge.'
    case 'ready': return demo ? (touch ? 'Ready. Tap Release.' : 'Ready. Press Space or Release.') : 'Push both hands toward the camera.'
    case 'released': return ''
  }

  const blueUp = blue.phase === 'charging' || blue.phase === 'active'
  const redUp = red.phase === 'charging' || red.phase === 'active'
  if (demo) {
    if (blueUp && redUp) return 'Bringing them together.'
    if (blue.phase === 'active' || red.phase === 'active') return touch ? 'Fully charged. Tap Release.' : 'Fully charged. Press Space or Release.'
    if (blueUp || redUp) return touch ? 'Drag to steer it.' : 'Move to steer it. Scroll to bring it closer or push it away.'
    return touch ? 'Choose an ability.' : 'Choose an ability below, or press 1, 2 or 3.'
  }

  if (canCombine) return 'Bring your hands together.'
  if (blue.phase === 'active' || red.phase === 'active') return `Fully charged. Push forward to release, or raise ${blueUp ? 'two fingers' : 'one finger'} on your other hand.`
  if (blueUp) return 'Hold to charge. Raise two fingers on your other hand for Red.'
  if (redUp) return 'Hold to charge. Raise one finger on your other hand for Blue.'
  if (left === null && right === null) return 'Hold a hand up where the camera can see it.'
  return 'Raise one finger for Blue, or two for Red.'
}
