import gsap from 'gsap'
import { Color, MathUtils, Vector3 } from 'three'
import type { AbilityId } from '../config'
import { clamp, damp, lerp, ramp, smooth } from '../utils/math'
import type { AbilityEvent, AbilityManager } from './AbilityManager'
import { projectVideoPoint } from '../utils/videoProjection'

/** Stage dimensions shared by the simulation and the scenery. */
export const STAGE = {
  camera: new Vector3(0, 0.5, 7.5),
  floorY: -2.6,
  gates: 9,
  gateZ: (i: number) => -7 - i * 8.5,
}

export const PALETTE: Record<AbilityId, Color> = {
  blue: new Color(0.05, 0.32, 1.0),
  red: new Color(1.0, 0.045, 0.07),
  purple: new Color(0.5, 0.1, 1.0),
}

export interface OrbVisual {
  readonly id: AbilityId
  pos: Vector3
  vel: Vector3
  /** 0 = gone, 1 = fully formed. */
  presence: number
  /** Smoothed charge. */
  charge: number
  radius: number
  /** Overall brightness, including transient surges. */
  energy: number
  surge: number
  /** Effect-local clock; runs faster as the orb charges. */
  time: number
}

export interface Projectile {
  kind: AbilityId | null
  t: number
  duration: number
  from: Vector3
  to: Vector3
  pos: Vector3
  radius: number
  /** Brightness of the scar left behind it. */
  trail: number
}

export interface Blast {
  kind: AbilityId | null
  t: number
  duration: number
  pos: Vector3
  size: number
}

export interface Wave {
  pos: Vector3
  t: number
  life: number
  reach: number
  strength: number
}

export type Cue = { type: 'collide' | 'launch' | 'impact'; ability: AbilityId }

/** View dimensions for the scenery or the camera video's screen-space projection. */
export interface Viewport {
  halfWidth: number
  halfHeight: number
  /** Camera mode uses the video's normalized coordinates directly, without scenery edge clamps. */
  screenSpace?: boolean
  /** Intrinsic video width / height, used to account for object-fit: cover cropping. */
  videoAspect?: number
}

const newOrb = (id: AbilityId): OrbVisual => ({
  id, pos: new Vector3(), vel: new Vector3(), presence: 0, charge: 0, radius: 0.3, energy: 0, surge: 0, time: Math.random() * 40,
})

const COLLIDE_AT = 0.68

/**
 * Turns ability state into motion, light and impact. Pure simulation: components read it every
 * frame and copy it into uniforms, so nothing here ever triggers a React render.
 */
export class EnergySystem {
  readonly orbs = { blue: newOrb('blue'), red: newOrb('red'), purple: newOrb('purple') }
  readonly projectile: Projectile = {
    kind: null, t: 0, duration: 1, from: new Vector3(), to: new Vector3(), pos: new Vector3(), radius: 0, trail: 0,
  }
  readonly blast: Blast = { kind: null, t: 0, duration: 1, pos: new Vector3(), size: 1 }
  readonly waves: Wave[] = Array.from({ length: 4 }, () => ({ pos: new Vector3(), t: 1, life: 1, reach: 1, strength: 0 }))
  /** How shattered each gate is, 0..1. */
  readonly broken = new Float32Array(STAGE.gates)
  /** Arc between Blue and Red as they come together. */
  tether = 0

  /** Camera and lens state, animated by GSAP. */
  readonly fx = { flash: 0, shake: 0, blur: 0, zoom: 0, timeScale: 1, dim: 0 }
  readonly flashColor = new Color(1, 1, 1)
  readonly flashAt = new Vector3()

  /** Lowered for prefers-reduced-motion. */
  comfort = 1
  time = 0

  private listeners = new Set<(c: Cue) => void>()
  private orbit = { angle: 0, radius: 1 }
  private collided = false
  private gateTarget = new Float32Array(STAGE.gates)
  private nextWave = 0
  private target = new Vector3()
  private prev = new Vector3()

  constructor(private abilities: AbilityManager) {
    abilities.on((e) => this.onEvent(e))
  }

  onCue(fn: (c: Cue) => void) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  private cue(type: Cue['type'], ability: AbilityId) {
    for (const fn of this.listeners) fn({ type, ability })
  }

  // ── Events ──────────────────────────────────────────────────────────────────────────────────

  private onEvent(e: AbilityEvent) {
    const { fx, orbs } = this
    switch (e.type) {
      case 'activate':
        orbs[e.ability].presence = 0
        orbs[e.ability].charge = 0
        orbs[e.ability].surge = 1.2
        break
      case 'stage':
        orbs[e.ability].surge = e.stage === 4 ? 1.6 : 0.8
        if (e.ability === 'red') this.wave(orbs.red.pos, 2.4 + e.stage * 0.5, 0.35 + e.stage * 0.12, 0.8)
        this.bump(e.stage === 4 ? 0.32 : 0.12)
        break
      case 'combine': {
        const d = this.target.copy(orbs.blue.pos).sub(orbs.red.pos)
        this.orbit.angle = Math.atan2(d.y, d.x)
        this.orbit.radius = d.length() / 2
        this.collided = false
        gsap.to(fx, { dim: 0.55, duration: 0.8, overwrite: 'auto' })
        gsap.to(fx, { zoom: 0.35, duration: 2, ease: 'power2.inOut', overwrite: 'auto' })
        break
      }
      case 'charged':
        orbs.purple.surge = 1.8
        this.wave(orbs.purple.pos, 6, 0.7, 1.1)
        this.bump(0.45)
        break
      case 'split':
        gsap.to(fx, { dim: 0, zoom: 0, duration: 0.6, overwrite: 'auto' })
        break
      case 'end':
        if (e.ability === 'purple') gsap.to(fx, { dim: 0, zoom: 0, duration: 0.8, overwrite: 'auto' })
        if (e.reason === 'cancel') this.wave(orbs[e.ability].pos, 1.6, 0.25, 0.5)
        break
      case 'release':
        if (e.ability === 'purple') this.releasePurple()
        else this.releaseSingle(e.ability)
        break
      case 'relock':
        this.gateTarget.fill(0)
        break
    }
  }

  private bump(amount: number) {
    gsap.killTweensOf(this.fx, 'shake')
    this.fx.shake = Math.max(this.fx.shake, amount * this.comfort)
    gsap.to(this.fx, { shake: 0, duration: 0.5 + amount, ease: 'power2.out' })
  }

  private flash(color: Color, at: Vector3, amount: number, seconds: number) {
    this.flashColor.copy(color).lerp(new Color(1, 1, 1), 0.12)
    this.flashAt.copy(at)
    gsap.killTweensOf(this.fx, 'flash')
    // Capped well below full white and never repeated quickly, to stay photosensitivity-safe.
    this.fx.flash = amount * this.comfort
    gsap.to(this.fx, { flash: 0, duration: seconds, ease: 'power2.out' })
  }

  private wave(pos: Vector3, reach: number, strength: number, life: number) {
    const w = this.waves[this.nextWave++ % this.waves.length]
    w.pos.copy(pos)
    Object.assign(w, { t: 0, life, reach, strength: strength * lerp(0.4, 1, this.comfort) })
  }

  private releasePurple() {
    const { fx, orbs } = this
    const orb = orbs.purple
    gsap
      .timeline()
      // Anticipation: the world holds its breath and the sphere draws in.
      .to(fx, { timeScale: 0.25, dim: 0.85, zoom: 0.7, duration: 0.3, ease: 'power3.out', overwrite: 'auto' })
      .to(orb, { radius: orb.radius * 0.62, duration: 0.36, ease: 'power2.in' }, 0)
      .add(() => {
        this.launch('purple', orb.pos, orb.radius * 1.5, new Vector3(0, 1.1, -74), 1.05)
        this.flash(PALETTE.purple, orb.pos, 0.8, 0.55)
        this.wave(orb.pos, 9, 1, 1.2)
        this.bump(0.9)
      }, 0.38)
      .set(fx, { timeScale: 1 }, 0.38)
      .to(fx, { zoom: -0.8, duration: 0.18, ease: 'power4.out' }, 0.38)
      .to(fx, { dim: 0, duration: 0.4 }, 0.38)
      .fromTo(fx, { blur: this.comfort }, { blur: 0, duration: 0.9, ease: 'power2.in', immediateRender: false }, 0.38)
      .to(fx, { zoom: 0, duration: 1.8, ease: 'power2.inOut' }, 0.9)
  }

  private releaseSingle(kind: 'blue' | 'red') {
    const orb = this.orbs[kind]
    this.launch(kind, orb.pos, orb.radius, new Vector3(orb.pos.x * 0.3, 0.6, kind === 'red' ? -29 : -21), 0.5)
    this.flash(PALETTE[kind], orb.pos, 0.4, 0.3)
    this.wave(orb.pos, 5, 0.6, 0.8)
    this.bump(0.4)
    gsap.fromTo(this.fx, { zoom: -0.35 }, { zoom: 0, duration: 0.8, ease: 'power2.out' })
    gsap.fromTo(this.fx, { blur: 0.4 * this.comfort }, { blur: 0, duration: 0.5 })
  }

  private launch(kind: AbilityId, from: Vector3, radius: number, to: Vector3, duration: number) {
    const p = this.projectile
    p.from.copy(from)
    p.pos.copy(from)
    p.to.copy(to)
    Object.assign(p, { kind, t: 0, duration, radius, trail: 1 })
    this.orbs[kind].presence = 0
    this.cue('launch', kind)
  }

  private impact() {
    const p = this.projectile
    const kind = p.kind!
    const big = kind === 'purple'
    this.blast.pos.copy(p.to)
    Object.assign(this.blast, { kind, t: 0, duration: big ? 2.7 : 1.3, size: big ? 24 : kind === 'red' ? 8 : 5.5 })
    p.kind = null
    this.wave(p.to, big ? 60 : 16, big ? 1.2 : 0.6, big ? 1.8 : 0.9)
    this.flash(PALETTE[kind], p.to, big ? 0.85 : 0.4, big ? 0.9 : 0.4)
    this.bump(big ? 1 : 0.55)
    // Purple's path stays erased until the ability relocks; lesser hits heal by themselves.
    if (!big) gsap.delayedCall(1.6, () => {
      if (this.projectile.kind !== 'purple' && this.abilities.purple.phase !== 'released') this.gateTarget.fill(0)
    })
    this.cue('impact', kind)
  }

  // ── Simulation ──────────────────────────────────────────────────────────────────────────────

  update(rawDt: number, view: Viewport) {
    const dt = rawDt * this.fx.timeScale
    this.time += dt
    this.updateOrbs(dt, rawDt, view)
    this.updateProjectile(dt)
    if (this.blast.kind) {
      this.blast.t += dt / this.blast.duration
      if (this.blast.t >= 1) this.blast.kind = null
    }
    for (const w of this.waves) w.t = Math.min(1, w.t + dt / w.life)
    for (let i = 0; i < STAGE.gates; i++) {
      const target = this.gateTarget[i]
      this.broken[i] += (target - this.broken[i]) * damp(target > 0 ? 2.6 : 1.5, dt)
      if (target === 0 && this.broken[i] < 0.002) this.broken[i] = 0
    }
  }

  private updateOrbs(dt: number, rawDt: number, view: Viewport) {
    const { purple } = this.abilities
    const fusing = this.abilities.fusing
    const progress = purple.progress
    // Orbs shrink on narrow screens so two of them still fit.
    const fit = clamp(view.halfWidth / 3.6, 0.62, 1.1)
    const place = (out: Vector3, s: { x: number; y: number; proximity: number }) => {
      const projected = view.screenSpace
        ? projectVideoPoint(s.x, s.y, view.videoAspect ?? view.halfWidth / view.halfHeight, view.halfWidth / view.halfHeight)
        : null
      const x = projected ? projected.x * 2 - 1 : clamp((s.x * 2 - 1) * 1.12, -0.93, 0.93)
      const y = projected ? 1 - projected.y * 2 : clamp((1 - s.y * 2) * 1.12, -0.8, 0.86)
      return out.set(x * view.halfWidth, y * view.halfHeight, lerp(-0.6, 0.9, s.proximity))
    }

    for (const id of ['blue', 'red'] as const) {
      const s = this.abilities[id]
      const orb = this.orbs[id]
      const alive = (!!s.side || fusing) && !(fusing && this.collided)
      this.prev.copy(orb.pos)

      if (alive && fusing) {
        // Spiral in around the midpoint, faster and tighter until they strike.
        const k = clamp(progress / COLLIDE_AT)
        const spin = this.orbit.angle + (id === 'red' ? Math.PI : 0) + Math.PI * 2 * 2.6 * k * k
        const r = this.orbit.radius * (1 - Math.pow(k, 2.4))
        place(this.target, purple)
        this.target.x += Math.cos(spin) * r
        this.target.y += Math.sin(spin) * r * lerp(1, 0.72, k)
        this.target.z += Math.sin(spin * 1) * r * 0.5 * k
        orb.pos.lerp(this.target, damp(lerp(16, 34, k), dt))
      } else if (s.side) {
        place(this.target, s)
        if (orb.presence < 0.02) orb.pos.copy(this.target)
        else orb.pos.lerp(this.target, damp(20, rawDt))
      }
      this.measureVelocity(orb, rawDt)

      const charge = alive ? (fusing ? Math.max(s.charge, 0.6 + 0.4 * progress) : s.charge) : 0
      orb.presence += ((alive ? 1 : 0) - orb.presence) * damp(alive ? 7 : 11, dt)
      if (alive) orb.charge += (charge - orb.charge) * damp(6, dt)
      const base = id === 'blue' ? lerp(0.2, 0.56, smooth(orb.charge)) : lerp(0.17, 0.5, smooth(orb.charge))
      const size = base * lerp(0.82, 1.3, s.proximity) * fit * (1 + 0.14 * orb.surge)
      if (alive) orb.radius += (size - orb.radius) * damp(9, dt)
      this.pulse(orb, dt, lerp(0.75, 1.25, s.proximity))
    }

    if (fusing && !this.collided && progress >= COLLIDE_AT) this.collide(purple.x, purple.y, place)

    const p = this.orbs.purple
    const alive = fusing && this.collided
    this.prev.copy(p.pos)
    if (alive) {
      place(this.target, purple)
      p.pos.lerp(this.target, damp(14, rawDt))
      p.charge += (purple.charge - p.charge) * damp(5, dt)
      const birth = ramp(progress, COLLIDE_AT, 1)
      const size = lerp(lerp(0.18, 0.62, smooth(birth)), 1.12, smooth(p.charge)) * lerp(0.9, 1.2, purple.proximity) * fit
      p.radius += (size * (1 + 0.1 * p.surge) - p.radius) * damp(7, dt)
    }
    const holding = this.abilities.purple.phase === 'released' && this.abilities.purple.releasedFor < 0.38 && !this.projectile.kind
    p.presence += ((alive || holding ? 1 : 0) - p.presence) * damp(alive ? 9 : 12, dt)
    this.measureVelocity(p, rawDt)
    this.pulse(p, dt, lerp(0.9, 1.3, purple.proximity))

    // Arcs reach across when both orbs are up and close, inviting them together.
    const apart = this.orbs.blue.pos.distanceTo(this.orbs.red.pos)
    const linked = Math.min(this.orbs.blue.presence, this.orbs.red.presence)
    const wanted = fusing ? (this.collided ? 0 : 1) : linked * ramp(apart, view.halfWidth * 1.3, view.halfWidth * 0.5) * 0.6
    this.tether += (wanted - this.tether) * damp(8, dt)
  }

  private collide(x: number, y: number, place: (out: Vector3, s: { x: number; y: number; proximity: number }) => void) {
    this.collided = true
    const p = this.orbs.purple
    place(p.pos, { x, y, proximity: this.abilities.purple.proximity })
    Object.assign(p, { presence: 0.3, charge: 0, radius: 0.05, surge: 2.2 })
    this.flash(PALETTE.purple, p.pos, 0.8, 0.5)
    this.wave(p.pos, 8, 0.95, 1.1)
    this.bump(0.7)
    gsap.to(this.fx, { dim: 0.3, zoom: 0.15, duration: 0.9, overwrite: 'auto' })
    this.cue('collide', 'purple')
  }

  private measureVelocity(orb: OrbVisual, dt: number) {
    if (dt <= 0) return
    this.target.copy(orb.pos).sub(this.prev).divideScalar(dt).clampLength(0, 14)
    orb.vel.lerp(this.target, damp(12, dt))
  }

  private pulse(orb: OrbVisual, dt: number, intensity: number) {
    orb.surge *= Math.exp(-3.2 * dt)
    const target = orb.presence * lerp(0.55, 1.15, orb.charge) * intensity + orb.surge * 0.35 * orb.presence
    orb.energy += (target - orb.energy) * damp(14, dt)
    orb.time += dt * lerp(0.8, 1.9, orb.charge)
  }

  private updateProjectile(dt: number) {
    const p = this.projectile
    if (!p.kind) {
      p.trail *= Math.exp(-1.7 * dt)
      return
    }
    p.t = Math.min(1, p.t + dt / p.duration)
    const eased = Math.pow(p.t, 1.7)
    p.pos.lerpVectors(p.from, p.to, eased)
    if (p.kind === 'purple') p.radius += dt * 2.6
    for (let i = 0; i < STAGE.gates; i++) if (p.pos.z < STAGE.gateZ(i) + 1) this.gateTarget[i] = 1
    if (p.t >= 1) this.impact()
  }

  /** Bright moments worth lighting the whole stage with. */
  get blastGlow() {
    const { t, kind } = this.blast
    return kind ? Math.pow(1 - t, 1.6) * MathUtils.smoothstep(t, 0, 0.04) : 0
  }
}
