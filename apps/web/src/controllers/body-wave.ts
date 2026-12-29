import {
  BODY_REST,
  HEAD_LEAD,
  JOINT_LIMIT,
  TIP_SHARE,
  WAVE_ACCELERATION_MAX,
  WAVE_PULL,
  WAVE_SPEED_RATE,
  WAVE_SPRING,
  WAVE_STEP,
} from './constants'
import { LooseSpring } from './loose-spring'
import type { WavePull } from './types'
import { approach, clamp, soften } from './utils'

/** Тело догоняет стопы: сначала таз, за ним грудь, руки и ткань. Углы звеньев внутри — от мира, наружу — от стоп. */
export class BodyWave {
  private readonly hips = new LooseSpring(WAVE_SPRING.hips)
  private readonly chest = new LooseSpring(WAVE_SPRING.chest)
  private readonly arm = new LooseSpring(WAVE_SPRING.arm)
  private readonly fore = new LooseSpring(WAVE_SPRING.fore)
  private readonly shift = new LooseSpring(WAVE_SPRING.shift)
  private readonly drop = new LooseSpring(WAVE_SPRING.drop)
  private readonly roll = new LooseSpring(WAVE_SPRING.roll)
  private readonly flare = new LooseSpring(WAVE_SPRING.flare)
  private readonly clothX = new LooseSpring(WAVE_SPRING.cloth)
  private readonly clothZ = new LooseSpring(WAVE_SPRING.cloth)
  private readonly tipX = new LooseSpring(WAVE_SPRING.tip)
  private readonly tipZ = new LooseSpring(WAVE_SPRING.tip)
  private readonly sleeve = new LooseSpring(WAVE_SPRING.sleeve)
  private readonly heel = new LooseSpring(WAVE_SPRING.heel)

  private readonly joints = [this.hips, this.chest, this.arm, this.fore]
  private readonly followers = [
    this.shift,
    this.drop,
    this.roll,
    this.flare,
    this.clothX,
    this.clothZ,
    this.tipX,
    this.tipZ,
    this.sleeve,
    this.heel,
  ]

  private turn = 0
  private speed = 0
  private lead = 0

  get isResting(): boolean {
    return (
      Math.abs(this.speed) < BODY_REST.speed &&
      this.joints.every((spring) => spring.isResting) &&
      this.followers.every((spring) => spring.isResting)
    )
  }

  /** Углы и сдвиги от стойки. Голова здесь только опережает поворот, предел шеи считают вместе со взглядом. */
  get offsets() {
    const { hips, chest, arm, fore } = this
    const hipsLag = soften(hips.value - this.turn, JOINT_LIMIT.hips)
    return {
      hips: hipsLag,
      chest: hipsLag + soften(chest.value - hips.value, JOINT_LIMIT.chest),
      arm: soften(arm.value - chest.value, JOINT_LIMIT.arm),
      fore: soften(fore.value - arm.value, JOINT_LIMIT.fore),
      lead: this.lead,
      shift: this.shift.value,
      drop: this.drop.value,
      roll: this.roll.value,
      flare: this.flare.value,
      clothX: this.clothX.value,
      // Полы и пояс отлетают только назад: вперёд их не пускают бёдра
      clothZ: Math.min(0, this.clothZ.value),
      tipX: this.tipX.value,
      tipZ: Math.min(0, this.tipZ.value),
      sleeve: this.sleeve.value,
      heel: Math.max(0, this.heel.value),
    }
  }

  /** Ставит тело ровно над стопами, повёрнутыми на `turn`. */
  park(turn: number): void {
    for (const spring of this.joints) spring.park(turn)
    for (const spring of this.followers) spring.park(0)
    this.turn = turn
    this.speed = 0
    this.lead = 0
  }

  /** Толчок вниз, м/с: колени подседают и возвращаются. */
  dip(speed: number): void {
    this.drop.velocity += speed
  }

  /** Стопы за `delta` секунд пришли в `turn`: внутри кадра они двигались равномерно. */
  step(turn: number, delta: number): void {
    const from = this.turn
    this.turn = turn
    if (delta === 0) return

    const count = Math.ceil(delta / WAVE_STEP)
    const step = delta / count
    const speed = (turn - from) / delta
    for (let i = 1; i <= count; i++) {
      const before = this.speed
      this.speed += (speed - before) * approach(WAVE_SPEED_RATE, step)
      const acceleration = clamp((this.speed - before) / step, -WAVE_ACCELERATION_MAX, WAVE_ACCELERATION_MAX)
      this.pull(from + ((turn - from) * i) / count, acceleration, step)
    }
  }

  private pull(turn: number, acceleration: number, step: number): void {
    const { speed } = this
    const pace = Math.abs(speed)
    this.hips.step(turn, step)
    this.chest.step(turn, step)
    this.arm.step(this.chest.value, step)
    this.fore.step(this.arm.value, step)

    this.shift.step(targetOf(WAVE_PULL.shift, speed), step)
    this.drop.step(targetOf(WAVE_PULL.drop, pace), step)
    this.roll.step(targetOf(WAVE_PULL.roll, speed), step)
    this.flare.step(targetOf(WAVE_PULL.flare, pace), step)
    this.clothX.step(targetOf(WAVE_PULL.clothX, speed, acceleration), step)
    this.clothZ.step(targetOf(WAVE_PULL.clothZ, pace), step)
    this.tipX.step(this.clothX.value * TIP_SHARE.x, step)
    this.tipZ.step(this.clothZ.value * TIP_SHARE.z, step)
    this.sleeve.step(targetOf(WAVE_PULL.sleeve, speed, acceleration), step)
    this.heel.step(targetOf(WAVE_PULL.heel, Math.max(0, pace - WAVE_PULL.heel.from)), step)

    const lead = clamp(speed * HEAD_LEAD.time, -HEAD_LEAD.limit, HEAD_LEAD.limit)
    this.lead += (lead - this.lead) * approach(HEAD_LEAD.rate, step)
  }
}

const targetOf = (pull: WavePull, speed: number, acceleration = 0): number =>
  clamp(speed * pull.speed + acceleration * (pull.acceleration ?? 0), -pull.limit, pull.limit)
