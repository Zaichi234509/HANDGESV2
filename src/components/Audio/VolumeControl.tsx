import { persist, useStore } from '../../state/store'
import { audio } from '../../systems/runtime'

export function VolumeControl() {
  const volume = useStore((s) => s.volume)
  const sound = useStore((s) => s.sound)
  return (
    <label className="grid grid-cols-[1fr_auto] gap-y-2">
      <span className="font-bold">Volume</span>
      <span className="text-mute tabular-nums">{sound ? `${Math.round(volume * 100)}%` : 'Off'}</span>
      <input
        type="range" min={0} max={1} step={0.01} value={volume}
        className="col-span-2 w-full accent-purple-tech"
        onChange={(e) => {
          const v = Number(e.target.value)
          audio.unlock()
          useStore.setState({ volume: v, sound: v > 0 })
          persist('volume', String(v))
          persist('sound', v > 0 ? 'on' : 'off')
        }}
      />
    </label>
  )
}
