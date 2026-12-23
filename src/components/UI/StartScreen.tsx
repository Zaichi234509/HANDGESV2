import { useHandTracking } from '../../hooks/useHandTracking'
import { HandTrackingSystem } from '../../systems/HandTrackingSystem'
import { tracking } from '../../systems/runtime'
import { HandGlyph } from './HandGlyph'

export function StartScreen() {
  const { startCamera, startDemo } = useHandTracking()
  const supported = HandTrackingSystem.supported
  const preload = () => void tracking.preload().catch(() => {})

  return (
    <main className="safe-area fixed inset-0 z-10 flex flex-col items-center justify-end bg-linear-to-t from-ink via-ink/55 via-35% to-transparent text-center">
      <div className="flex w-full max-w-2xl flex-col items-center pb-[4vh]">
        <h1 className="legible font-display text-[clamp(3.25rem,17vw,7rem)] leading-[0.95] font-extrabold tracking-[-0.03em] short:text-[5rem]">Limitless</h1>

        <ul className="legible mt-5 flex items-start justify-center gap-7 text-sm leading-snug text-mute sm:gap-12 sm:text-base">
          <li className="flex flex-col items-center gap-2">
            <HandGlyph gesture="point" side="left" className="h-12 text-blue-tech" />
            <span><b className="block text-lg text-paper">Blue</b>One finger</span>
          </li>
          <li className="flex flex-col items-center gap-2">
            <span className="flex text-purple-tech">
              <HandGlyph gesture="point" side="left" className="h-12" />
              <HandGlyph gesture="two" side="right" className="-ml-2 h-12" />
            </span>
            <span><b className="block text-lg whitespace-nowrap text-paper">Hollow Purple</b>Bring both together</span>
          </li>
          <li className="flex flex-col items-center gap-2">
            <HandGlyph gesture="two" side="right" className="h-12 text-red-tech" />
            <span><b className="block text-lg text-paper">Red</b>Two fingers</span>
          </li>
        </ul>

        <div className="mt-7 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row">
          {supported && (
            <button onPointerEnter={preload} onFocus={preload} onClick={() => startCamera()} className="rounded-full bg-paper px-8 py-3.5 text-lg font-bold text-ink transition-colors hover:bg-white">
              Start experience
            </button>
          )}
          <button onClick={startDemo} className="rounded-full border border-white/35 bg-ink/50 px-8 py-3.5 text-lg font-bold transition-colors hover:border-white/70 hover:bg-ink/80">
            Play without camera
          </button>
        </div>
        <p className="legible mt-4 max-w-md text-sm text-balance text-mute">
          {supported
            ? 'Uses your camera to follow your hands. Video never leaves your device.'
            : 'This browser can’t use a camera here. Open the page over HTTPS in a current version of Chrome, Edge, Safari or Firefox to use your hands.'}
        </p>
      </div>
    </main>
  )
}
