export interface Ripple {
  active: boolean
  x: number
  y: number
  z: number
  start: number
  speed: number
  width: number
  amplitude: number
  life: number
}

export interface RippleOptions {
  speed: number
  width: number
  amplitude: number
  life: number
}

/**
 * Pooled gravitational ripples. Each ripple is an expanding front that nudges
 * nearby stars outward and then lets them settle back into their orbit.
 */
export class RippleField {
  readonly ripples: Ripple[]
  private cursor = 0

  constructor(capacity: number) {
    this.ripples = Array.from({ length: capacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      start: 0,
      speed: 0,
      width: 0,
      amplitude: 0,
      life: 0,
    }))
  }

  spawn(x: number, y: number, z: number, time: number, options: RippleOptions) {
    const ripple = this.ripples[this.cursor]
    this.cursor = (this.cursor + 1) % this.ripples.length
    Object.assign(ripple, { active: true, x, y, z, start: time, ...options })
  }

  /** Radius of the expanding front for a ripple at `time`, or null when it has ended. */
  frontRadius(ripple: Ripple, time: number) {
    const age = time - ripple.start
    if (!ripple.active || age < 0 || age > ripple.life) return null
    return age * ripple.speed
  }

  displace(positions: Float32Array, count: number, time: number) {
    for (const ripple of this.ripples) {
      if (this.frontRadius(ripple, time) === null) continue
      const age = time - ripple.start
      const front = age * ripple.speed
      const fade = 1 - age / ripple.life

      for (let i = 0; i < count; i++) {
        const o = i * 3
        const dx = positions[o] - ripple.x
        const dy = positions[o + 1] - ripple.y
        const dz = positions[o + 2] - ripple.z
        const d = Math.hypot(dx, dy, dz)
        if (d < 1e-4) continue

        const delta = Math.abs(d - front)
        if (delta >= ripple.width) continue

        const push = ripple.amplitude * (1 - delta / ripple.width) * fade
        positions[o] += (dx / d) * push
        positions[o + 1] += (dy / d) * push
        positions[o + 2] += (dz / d) * push
      }
    }
  }
}
