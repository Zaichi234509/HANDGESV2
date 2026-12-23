import type { AbilityId } from '../../config'
import { useStore } from '../../state/store'
import { demo } from '../../systems/runtime'
import { ABILITY } from '../UI/abilities'

const LABEL = {
  ready: 'Ready', charging: 'Charging', active: 'Active', cooldown: 'Recovering',
  locked: 'Locked', combining: 'Combining', released: 'Released',
}
/** Blue fills toward the centre, Red fills toward the centre, Purple opens outward from it. */
const ORIGIN: Record<AbilityId, string> = { blue: 'origin-left', red: 'origin-right', purple: 'origin-center' }
const ALIGN: Record<AbilityId, string> = { blue: 'items-start text-left', purple: 'items-center text-center', red: 'items-end text-right' }

export function AbilityRail() {
  return (
    <div className="grid w-full max-w-3xl grid-cols-[1fr_1.15fr_1fr] gap-2 sm:gap-5">
      <Meter id="blue" />
      <Meter id="purple" />
      <Meter id="red" />
    </div>
  )
}

function Meter({ id }: { id: AbilityId }) {
  const state = useStore((s) => s.view[id])
  const isDemo = useStore((s) => s.mode === 'demo')
  const { name, kanji, text, bg } = ABILITY[id]
  // While Purple holds them, Blue and Red are no longer charging on their own.
  const merged = useStore((s) => id !== 'purple' && ['combining', 'charging', 'ready'].includes(s.view.purple.phase))
  const cooling = state.cooldown > 0
  const live = state.percent > 0 || state.phase === 'released'
  const status = merged
    ? 'Merged'
    : cooling
      ? `${id === 'purple' ? LABEL.locked : LABEL.cooldown} ${state.cooldown.toFixed(1)}s`
      : `${LABEL[state.phase]}${live && state.phase !== 'released' && state.percent < 100 ? ` ${state.percent}%` : ''}`

  const body = (
    <>
      <span className={`flex items-baseline gap-2 ${id === 'red' ? 'flex-row-reverse' : ''}`}>
        <span lang="ja" className={`font-display text-2xl leading-none font-extrabold transition-colors sm:text-3xl ${live ? text : 'text-paper/75'}`}>{kanji}</span>
        <span className="text-sm font-bold whitespace-nowrap sm:text-base">{name}</span>
      </span>
      <span className="relative block h-[3px] w-full overflow-hidden rounded-full bg-white/20">
        <span
          className={`absolute inset-0 ${ORIGIN[id]} ${bg} transition-transform duration-100 ease-linear`}
          style={{ transform: `scaleX(${merged || state.phase === 'released' ? 1 : state.percent / 100})` }}
        />
      </span>
      <span className={`text-[13px] whitespace-nowrap tabular-nums sm:text-sm ${live ? text : 'text-mute'}`}>{status}</span>
    </>
  )

  const layout = `legible flex flex-col gap-2 ${ALIGN[id]}`
  if (!isDemo) return <div className={layout}>{body}</div>
  return (
    <button
      onClick={(e) => {
        demo.toggle(id)
        e.currentTarget.blur() // So Space releases the ability instead of pressing this again.
      }}
      disabled={cooling || state.phase === 'released'}
      className={`${layout} rounded-xl bg-ink/40 px-2 py-3 sm:px-3 transition-colors not-disabled:hover:bg-white/10 disabled:opacity-60`}
    >
      {body}
    </button>
  )
}
