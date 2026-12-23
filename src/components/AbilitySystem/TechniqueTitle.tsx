import gsap from 'gsap'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AbilityId } from '../../config'
import { abilities, energy } from '../../systems/runtime'
import { ABILITY } from '../UI/abilities'

const PLACE: Record<AbilityId, string> = {
  blue: 'left-[max(1.25rem,6vw)] items-start',
  red: 'right-[max(1.25rem,6vw)] items-end',
  purple: 'left-1/2 -translate-x-1/2 items-center short:left-[max(1.25rem,6vw)] short:translate-x-0 short:items-start',
}

/** The technique's name, cut in as each ability is called. */
export function TechniqueTitle() {
  const [call, setCall] = useState<{ id: AbilityId; key: number } | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const show = (id: AbilityId) => setCall((c) => ({ id, key: (c?.key ?? 0) + 1 }))
    const offAbility = abilities.on((e) => {
      if (e.type === 'activate') show(e.ability)
      else if (e.type === 'end') setCall((c) => (c?.id === e.ability ? null : c))
    })
    const offCue = energy.onCue((c) => c.type === 'collide' && show('purple'))
    return () => {
      offAbility()
      offCue()
    }
  }, [])

  useLayoutEffect(() => {
    if (!call || !root.current) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const ctx = gsap.context(() => {
      const hold = call.id === 'purple' ? 1.7 : 1.1
      const tl = gsap.timeline({ onComplete: () => setCall((c) => (c?.key === call.key ? null : c)) })
      if (reduced) tl.from(root.current, { opacity: 0, duration: 0.2 })
      else
        tl.fromTo('[data-kanji]', { scale: 1.7, opacity: 0, filter: 'blur(14px)' }, { scale: 1, opacity: 1, filter: 'blur(0px)', duration: 0.42, ease: 'expo.out' })
          .fromTo('[data-line]', { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.45, ease: 'power3.out' }, 0.12)
          .fromTo('[data-name]', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }, 0.2)
      tl.to(root.current, { opacity: 0, duration: 0.45, ease: 'power1.in' }, `+=${hold}`)
    }, root)
    return () => ctx.revert()
  }, [call])

  if (!call) return null
  const a = ABILITY[call.id]
  return (
    <div key={call.key} ref={root} role="status" className={`legible pointer-events-none fixed top-[max(4rem,13vh)] z-10 flex flex-col gap-3 ${PLACE[call.id]}`}>
      <div lang="ja" aria-hidden className={`flex items-start gap-3 font-display font-extrabold ${call.id === 'red' ? 'flex-row-reverse' : ''}`}>
        <span data-kanji className={`block text-[clamp(4rem,15vh,9.5rem)] leading-none ${a.text}`}>{a.kanji}</span>
        <span data-line className="vertical-jp pt-1 text-[clamp(1.1rem,3vh,1.9rem)] leading-none">{a.technique}</span>
      </div>
      <p data-name className={call.id === 'red' ? 'text-right' : call.id === 'purple' ? 'text-center short:text-left' : ''}>
        <span className="block text-2xl font-bold">{a.name}</span>
        <span className="text-mute">{a.subtitle}</span>
      </p>
    </div>
  )
}
