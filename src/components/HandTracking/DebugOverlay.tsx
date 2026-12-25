import { useEffect, useRef } from 'react'
import { useStore } from '../../state/store'
import { abilities, energy, recognition, tracking } from '../../systems/runtime'

const BONES = [
  [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17],
]

/**
 * Developer mode only. This component is not mounted unless debug is switched on, and it is the
 * only code in the app that draws hand landmarks or technical tracking information.
 */
export function DebugOverlay() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLPreElement>(null)

  useEffect(() => {
    let raf = 0
    let frames = 0, since = performance.now(), fps = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      frames++
      const now = performance.now()
      if (now - since > 500) {
        fps = (frames * 1000) / (now - since)
        frames = 0
        since = now
      }
      const c = canvas.current
      const g = c?.getContext('2d')
      if (!c || !g) return
      const { video } = tracking
      const w = c.width, h = (c.height = Math.round(w * (video.videoWidth ? video.videoHeight / video.videoWidth : 0.75)))
      g.clearRect(0, 0, w, h)
      g.save()
      if (recognition.facing === 'user') {
        g.translate(w, 0)
        g.scale(-1, 1)
      }
      if (video.videoWidth) g.drawImage(video, 0, 0, w, h)
      for (const [slot, color] of [[recognition.slots.left, '#58adff'], [recognition.slots.right, '#ff5a62']] as const) {
        const t = slot.track
        if (!t) continue
        g.strokeStyle = g.fillStyle = color
        g.lineWidth = 2
        for (const bone of BONES) {
          g.beginPath()
          bone.forEach((i, k) => g[k ? 'lineTo' : 'moveTo'](t.landmarks[i].x * w, t.landmarks[i].y * h))
          g.stroke()
        }
        for (const p of t.landmarks) g.fillRect(p.x * w - 2, p.y * h - 2, 4, 4)
        g.beginPath()
        g.arc(t.anchor.x * w, t.anchor.y * h, 7, 0, 7)
        g.stroke()
      }
      g.restore()

      const s = tracking.stats
      const hand = (side: 'left' | 'right') => {
        const t = recognition.slots[side].track
        if (!t) return `${side.padEnd(6)}not in view`
        const f = t.fingers
        const bars = [f.thumb, f.index, f.middle, f.ring, f.pinky].map((v) => v.toFixed(1)).join(' ')
        return `${side.padEnd(6)}${t.gesture.padEnd(6)}saw ${t.candidate} ${t.confidence.toFixed(2)}\n      fingers ${bars}\n      scale ${t.scale.toFixed(2)}  push ${t.push.toFixed(2)}`
      }
      if (text.current) {
        text.current.textContent = [
          `render ${fps.toFixed(0)} fps, ${useStore.getState().tier}`,
          `track  ${s.fps.toFixed(0)} fps, ${s.inferenceMs.toFixed(0)} ms, ${s.delegate ?? 'off'}${s.threaded ? ' worker' : ''}`,
          hand('left'),
          hand('right'),
          `apart  ${recognition.control.apart?.toFixed(2) ?? 'n/a'}`,
          `blue   ${abilities.blue.phase} ${abilities.blue.charge.toFixed(2)}`,
          `red    ${abilities.red.phase} ${abilities.red.charge.toFixed(2)}`,
          `purple ${abilities.purple.phase} ${abilities.purple.progress.toFixed(2)} ${abilities.purple.charge.toFixed(2)}`,
          `shake  ${energy.fx.shake.toFixed(2)}`,
        ].join('\n')
      }
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <aside aria-label="Developer overlay" className="pointer-events-none fixed top-18 left-4 z-20 w-72 rounded-lg border border-line bg-ink/85 p-2">
      <canvas ref={canvas} width={320} height={240} className="w-full rounded" />
      <pre ref={text} className="mt-2 font-mono text-[11px] leading-snug whitespace-pre-wrap text-paper" />
    </aside>
  )
}
