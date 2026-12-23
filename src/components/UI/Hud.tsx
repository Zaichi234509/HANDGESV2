import { useStore } from '../../state/store'
import { demo } from '../../systems/runtime'
import { AbilityRail } from '../AbilitySystem/AbilityRail'
import { guide } from '../AbilitySystem/guide'
import { TechniqueTitle } from '../AbilitySystem/TechniqueTitle'
import { HandStatus } from '../HandTracking/HandStatus'
import { TopBar } from './TopBar'

export function Hud() {
  const isDemo = useStore((s) => s.mode === 'demo')
  const line = useStore(guide)
  const canRelease = useStore(
    (s) => s.mode === 'demo' && (s.view.purple.phase === 'ready' || (!s.view.canCombine && (s.view.blue.phase === 'active' || s.view.red.phase === 'active'))),
  )

  return (
    <>
      <TechniqueTitle />
      <div className="safe-area pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
        <TopBar />
        <div className="flex flex-col items-center gap-4">
          {canRelease && (
            <button onClick={() => demo.push()} className="pointer-events-auto short:absolute short:right-4 short:bottom-36 rounded-full bg-paper px-9 py-3 text-lg font-bold text-ink hover:bg-white">Release</button>
          )}
          <p aria-live="polite" className="legible min-h-6 text-center text-base text-balance sm:text-lg">{line}</p>
          <div className={`flex w-full items-end justify-center gap-6 ${isDemo ? 'pointer-events-auto max-w-3xl' : 'flex-wrap sm:flex-nowrap'}`}>
            {!isDemo && <div className="order-2 sm:order-1"><HandStatus side="left" /></div>}
            <div className="order-1 flex w-full max-w-3xl justify-center sm:order-2"><AbilityRail /></div>
            {!isDemo && <div className="order-3"><HandStatus side="right" /></div>}
          </div>
        </div>
      </div>
    </>
  )
}
