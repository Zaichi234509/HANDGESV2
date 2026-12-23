import type { AbilityId } from '../config'
import { clamp } from '../utils/math'
import type { AbilityEvent } from './AbilityManager'
import type { Cue } from './EnergySystem'

/** Levels the continuous voices follow, refreshed every frame. */
export interface AudioLevels {
  blue: number
  red: number
  purple: number
  blueCharge: number
  redCharge: number
  purpleCharge: number
  /** Stereo position, -1..1. */
  bluePan: number
  redPan: number
}

interface Voice {
  out: GainNode
  pan: StereoPannerNode
  set(level: number, charge: number, pan: number): void
}

/**
 * Every sound is synthesised here from oscillators and noise; there are no samples to license.
 * Accepts any BaseAudioContext so the mix can be rendered offline and measured.
 */
export class AudioManager {
  private ctx: BaseAudioContext | null = null
  private master!: GainNode
  private bus!: GainNode
  private reverb!: ConvolverNode
  private noise!: AudioBuffer
  private voices!: Record<AbilityId, Voice>
  private enabled = true
  private volume = 0.8

  /** Must be called from a user gesture; nothing exists or plays before that. */
  unlock() {
    if (this.ctx) {
      if (this.ctx instanceof AudioContext && this.ctx.state !== 'running') void this.ctx.resume()
      return
    }
    if (typeof AudioContext === 'undefined') return
    this.attach(new AudioContext({ latencyHint: 'interactive' }))
  }

  attach(ctx: BaseAudioContext) {
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.enabled ? this.volume : 0
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -12
    limiter.ratio.value = 12
    limiter.knee.value = 8
    limiter.attack.value = 0.003
    limiter.release.value = 0.22
    this.bus = ctx.createGain()
    this.bus.gain.value = 0.62
    this.bus.connect(limiter).connect(this.master).connect(ctx.destination)

    this.noise = this.makeNoise(3)
    this.reverb = ctx.createConvolver()
    this.reverb.buffer = this.makeImpulse(3.4)
    const wet = ctx.createGain()
    wet.gain.value = 0.55
    this.reverb.connect(wet).connect(this.bus)

    this.voices = { blue: this.blueVoice(), red: this.redVoice(), purple: this.purpleVoice() }
  }

  setEnabled(on: boolean) {
    this.enabled = on
    this.applyMaster()
  }

  setVolume(v: number) {
    this.volume = clamp(v)
    this.applyMaster()
  }

  /** Silence when the tab is hidden. */
  setSuspended(suspended: boolean) {
    if (!(this.ctx instanceof AudioContext)) return
    void (suspended ? this.ctx.suspend() : this.ctx.resume())
  }

  private applyMaster() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.04)
  }

  update(l: AudioLevels) {
    if (!this.ctx) return
    this.voices.blue.set(l.blue, l.blueCharge, l.bluePan)
    this.voices.red.set(l.red, l.redCharge, l.redPan)
    this.voices.purple.set(l.purple, l.purpleCharge, 0)
  }

  // ── Events ──────────────────────────────────────────────────────────────────────────────────

  onAbility(e: AbilityEvent) {
    if (!this.ctx) return
    switch (e.type) {
      case 'activate':
        if (e.ability === 'blue') {
          this.sweep({ from: 180, to: 1500, seconds: 0.42, gain: 0.16, type: 'sine' })
          this.burst({ seconds: 0.5, from: 500, to: 5200, gain: 0.16, q: 2.5, swell: true })
        } else {
          this.sweep({ from: 210, to: 46, seconds: 0.5, gain: 0.5, type: 'sine' })
          this.burst({ seconds: 0.35, from: 2400, to: 280, gain: 0.26, q: 0.8 })
        }
        break
      case 'stage':
        if (e.ability === 'blue') this.chime([523, 784, 1175][e.stage - 2], 0.09)
        else {
          this.sweep({ from: 150 + e.stage * 20, to: 38, seconds: 0.6, gain: 0.4 + e.stage * 0.05, type: 'triangle' })
          this.burst({ seconds: 0.4, from: 1800, to: 160, gain: 0.2, q: 0.7 })
        }
        break
      case 'combine':
        this.riser(1.9)
        break
      case 'charged':
        this.chime(311, 0.14)
        this.chime(466, 0.1)
        this.sweep({ from: 90, to: 32, seconds: 1.2, gain: 0.5, type: 'sine' })
        break
      case 'end':
        if (e.reason === 'cancel') this.sweep({ from: 620, to: 70, seconds: 0.35, gain: 0.14, type: 'triangle' })
        break
      case 'release':
        // The breath in before the launch.
        if (e.ability === 'purple') this.burst({ seconds: 0.38, from: 300, to: 7000, gain: 0.34, q: 1.4, swell: true })
        break
    }
  }

  onCue({ type, ability }: Cue) {
    if (!this.ctx) return
    if (type === 'collide') {
      this.sweep({ from: 260, to: 30, seconds: 1.5, gain: 0.85, type: 'sine' })
      this.burst({ seconds: 1.3, from: 6500, to: 180, gain: 0.42, q: 0.5 })
      this.chime(233, 0.12)
    } else if (type === 'launch') {
      const big = ability === 'purple' ? 1 : 0.5
      this.burst({ seconds: 0.6 + big * 0.7, from: ability === 'blue' ? 900 : 4200, to: ability === 'blue' ? 4800 : 240, gain: 0.7 * big, q: 0.7 })
      this.sweep({ from: 420, to: 42, seconds: 0.5 + 0.6 * big, gain: 0.8 * big, type: 'sawtooth', lowpass: 900 })
    } else {
      const big = ability === 'purple' ? 1 : 0.55
      this.sweep({ from: 120, to: 22, seconds: 1.2 + 1.8 * big, gain: 1.1 * big, type: 'sine' })
      this.burst({ seconds: 1.1 + 2.4 * big, from: 3200, to: 60, gain: 0.85 * big, q: 0.3 })
      this.burst({ seconds: 0.09, from: 7000, to: 3000, gain: 0.5 * big, q: 0.4 })
    }
  }

  // ── Continuous voices ───────────────────────────────────────────────────────────────────────

  private voice(): { input: GainNode; out: GainNode; pan: StereoPannerNode } {
    const ctx = this.ctx!
    const input = ctx.createGain()
    const out = ctx.createGain()
    out.gain.value = 0
    const pan = ctx.createStereoPanner()
    input.connect(out).connect(pan).connect(this.bus)
    const send = ctx.createGain()
    send.gain.value = 0.35
    pan.connect(send).connect(this.reverb)
    return { input, out, pan }
  }

  private osc(type: OscillatorType, freq: number, gain: number, to: AudioNode | AudioParam, detune = 0) {
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    o.detune.value = detune
    const g = ctx.createGain()
    g.gain.value = gain
    o.connect(g)
    g.connect(to as AudioNode) // Same call for nodes and params; only the typings differ.
    o.start()
    return { osc: o, gain: g }
  }

  private loopNoise(filter: BiquadFilterType, freq: number, q: number, gain: number, to: AudioNode) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = filter
    f.frequency.value = freq
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.value = gain
    src.connect(f).connect(g).connect(to)
    src.start()
    return { filter: f, gain: g }
  }

  private track(param: AudioParam, value: number, time = 0.08) {
    param.setTargetAtTime(value, this.ctx!.currentTime, time)
  }

  /** Gravitational hum, air being drawn inward, a glassy tone climbing with charge. */
  private blueVoice(): Voice {
    const { input, out, pan } = this.voice()
    this.osc('sine', 55, 0.5, input)
    const beat = this.osc('sine', 57.2, 0.42, input)
    const body = this.ctx!.createBiquadFilter()
    body.type = 'lowpass'
    body.frequency.value = 260
    body.connect(input)
    this.osc('sawtooth', 110, 0.16, body, -7)
    this.osc('sawtooth', 110, 0.16, body, 8)
    const air = this.loopNoise('bandpass', 900, 5, 0.12, input)
    const whine = this.osc('sine', 700, 0, input)
    const whine2 = this.osc('sine', 1050, 0, input)
    const lfo = this.osc('sine', 3, 260, air.filter.frequency)
    return {
      out, pan,
      set: (level, charge, x) => {
        this.track(out.gain, level * 0.42)
        this.track(pan.pan, clamp(x, -1, 1) * 0.6)
        this.track(beat.osc.frequency, 57 + charge * 5)
        this.track(body.frequency, 200 + charge * 800)
        this.track(air.filter.frequency, 700 + charge * 2400)
        this.track(air.gain.gain, 0.12 + charge * 0.4)
        this.track(lfo.osc.frequency, 2.5 + charge * 8)
        this.track(whine.osc.frequency, 620 + charge * charge * 1500, 0.15)
        this.track(whine2.osc.frequency, 935 + charge * charge * 2260, 0.15)
        this.track(whine.gain.gain, charge * 0.05)
        this.track(whine2.gain.gain, charge * 0.024)
      },
    }
  }

  /** Overdriven low end with pulses that quicken as pressure builds, plus crackle. */
  private redVoice(): Voice {
    const ctx = this.ctx!
    const { input, out, pan } = this.voice()
    const drive = ctx.createWaveShaper()
    drive.curve = Float32Array.from({ length: 512 }, (_, i) => Math.tanh((i / 255.5 - 1) * 2.6))
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 240
    drive.connect(tone).connect(input)
    this.osc('sawtooth', 41, 0.5, drive)
    this.osc('sawtooth', 41.6, 0.5, drive)
    this.osc('square', 61.5, 0.18, drive)
    const pulse = ctx.createGain()
    pulse.gain.value = 0.6
    const throb = this.osc('sine', 48, 0.8, pulse)
    pulse.connect(input)
    const lfo = this.osc('sine', 3, 0.5, pulse.gain)
    const crackle = this.loopNoise('highpass', 3800, 0.6, 0.02, input)
    const crackleLfo = this.osc('square', 13, 0.012, crackle.gain.gain)
    return {
      out, pan,
      set: (level, charge, x) => {
        this.track(out.gain, level * 0.44)
        this.track(pan.pan, clamp(x, -1, 1) * 0.6)
        this.track(tone.frequency, 180 + charge * 950)
        this.track(lfo.osc.frequency, 2.5 + charge * 9)
        this.track(throb.osc.frequency, 46 + charge * 14)
        this.track(crackle.gain.gain, 0.015 + charge * 0.06)
        this.track(crackleLfo.osc.frequency, 9 + charge * 22)
      },
    }
  }

  /** Both of the above, stacked an octave apart, with an unresolved chord rising through it. */
  private purpleVoice(): Voice {
    const ctx = this.ctx!
    const { input, out, pan } = this.voice()
    this.osc('sine', 36.7, 0.7, input)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 300
    filter.Q.value = 3
    filter.connect(input)
    const chord = [73.4, 110, 155.6, 220, 311.1].map((f, i) => this.osc('sawtooth', f, 0.13, filter, i % 2 ? 9 : -9))
    const wind = this.loopNoise('bandpass', 500, 1.2, 0.2, input)
    const shimmer = this.osc('triangle', 1244, 0, input)
    const tremolo = this.osc('sine', 6, 0, shimmer.gain.gain)
    return {
      out, pan,
      set: (level, charge) => {
        this.track(out.gain, level * 0.5)
        this.track(filter.frequency, 260 + charge * charge * 3400, 0.12)
        chord.forEach((c, i) => this.track(c.osc.detune, (i % 2 ? 9 : -9) + charge * 200, 0.2))
        this.track(wind.filter.frequency, 400 + charge * 3200)
        this.track(wind.gain.gain, 0.15 + charge * 0.35)
        this.track(shimmer.gain.gain, charge * 0.03)
        this.track(tremolo.gain.gain, charge * 0.02)
        this.track(tremolo.osc.frequency, 5 + charge * 12)
      },
    }
  }

  // ── One-shots ───────────────────────────────────────────────────────────────────────────────

  private send(node: AudioNode, wet = 0.5) {
    const s = this.ctx!.createGain()
    s.gain.value = wet
    node.connect(this.bus)
    node.connect(s).connect(this.reverb)
  }

  private sweep(o: { from: number; to: number; seconds: number; gain: number; type: OscillatorType; lowpass?: number }) {
    const ctx = this.ctx!
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = o.type
    osc.frequency.setValueAtTime(o.from, t)
    osc.frequency.exponentialRampToValueAtTime(o.to, t + o.seconds * 0.7)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(o.gain, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.seconds)
    if (o.lowpass) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = o.lowpass
      osc.connect(f).connect(g)
    } else osc.connect(g)
    this.send(g)
    osc.start(t)
    osc.stop(t + o.seconds + 0.05)
  }

  private burst(o: { seconds: number; from: number; to: number; gain: number; q: number; swell?: boolean }) {
    const ctx = this.ctx!
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = o.q < 0.6 ? 'lowpass' : 'bandpass'
    f.Q.value = o.q
    f.frequency.setValueAtTime(o.from, t)
    f.frequency.exponentialRampToValueAtTime(o.to, t + o.seconds)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    if (o.swell) {
      g.gain.exponentialRampToValueAtTime(o.gain, t + o.seconds * 0.92)
      g.gain.linearRampToValueAtTime(0, t + o.seconds)
    } else {
      g.gain.exponentialRampToValueAtTime(o.gain, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.seconds)
    }
    src.connect(f).connect(g)
    this.send(g)
    src.start(t, Math.random() * 2)
    src.stop(t + o.seconds + 0.05)
  }

  private chime(freq: number, gain: number) {
    const ctx = this.ctx!
    const t = ctx.currentTime
    for (const [ratio, level, seconds] of [[1, 1, 1.4], [2.76, 0.35, 0.8], [5.4, 0.14, 0.4]] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = freq * ratio
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(gain * level, t + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
      osc.connect(g)
      this.send(g, 0.9)
      osc.start(t)
      osc.stop(t + seconds + 0.05)
    }
  }

  private riser(seconds: number) {
    const ctx = this.ctx!
    const t = ctx.currentTime
    this.burst({ seconds, from: 240, to: 5200, gain: 0.3, q: 1.6, swell: true })
    for (const base of [110, 165, 233]) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(base, t)
      osc.frequency.exponentialRampToValueAtTime(base * 4, t + seconds)
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.setValueAtTime(300, t)
      f.frequency.exponentialRampToValueAtTime(4200, t + seconds)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.075, t + seconds * 0.95)
      g.gain.linearRampToValueAtTime(0, t + seconds)
      osc.connect(f).connect(g)
      this.send(g)
      osc.start(t)
      osc.stop(t + seconds + 0.05)
    }
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  private makeImpulse(seconds: number) {
    const ctx = this.ctx!
    const n = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(2, n, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c)
      let low = 0
      for (let i = 0; i < n; i++) {
        const k = i / n
        low += (Math.random() * 2 - 1 - low) * (0.75 - 0.6 * k) // Darker as it decays.
        data[i] = low * Math.pow(1 - k, 3.2)
      }
    }
    return buffer
  }
}
