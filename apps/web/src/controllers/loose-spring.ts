import { BODY_REST } from './constants'
import type { SpringRate } from './types'

/** Пружина с перелётом. Считается короткими шагами `WAVE_STEP`, поэтому объект один и меняется на месте. */
export class LooseSpring {
  value = 0
  velocity = 0

  private readonly rate: SpringRate
  private target = 0

  constructor(rate: SpringRate) {
    this.rate = rate
  }

  get isResting(): boolean {
    return Math.abs(this.value - this.target) < BODY_REST.distance && Math.abs(this.velocity) < BODY_REST.speed
  }

  park(value: number): void {
    this.value = value
    this.target = value
    this.velocity = 0
  }

  step(target: number, delta: number): void {
    const { stiffness, damping } = this.rate
    this.target = target
    this.velocity += (stiffness ** 2 * (target - this.value) - 2 * damping * stiffness * this.velocity) * delta
    this.value += this.velocity * delta
  }
}
