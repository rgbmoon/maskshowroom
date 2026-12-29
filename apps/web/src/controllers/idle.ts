import {
  IDLE,
  IDLE_BREATH,
  IDLE_FADE_WINDOW,
  IDLE_GESTURE,
  IDLE_HEAD,
  IDLE_SHARE,
  IDLE_SWAY,
  IDLE_WEIGHT,
  IDLE_ZOOM_DAMPING,
} from './constants'
import { clamp, smoothstep, wave } from './utils'

/** Покой: пока посетитель ничего не делает, фигура дышит, переносит вес и слегка поворачивается, а потом засыпает. */
export class Idle {
  /** Сколько секунд прошло с последнего действия. */
  private quiet = 0
  private amplitude = 0
  /** Время самих движений: пока они стоят, оно не идёт, и продолжаются они с того же места. */
  private time = 0
  /** На слабом телефоне покой выключен: кадры нужнее жестам. */
  private isAllowed = true

  /** Спит: само по себе ничего не сдвинется. */
  get isAsleep(): boolean {
    return this.amplitude === 0 && (this.quiet >= IDLE.sleep || !this.isAllowed)
  }

  /** Посетитель что-то сделал. */
  touch(): void {
    this.quiet = 0
  }

  /** Будит заснувшую фигуру, но начатый покой не прерывает. */
  wake(): void {
    if (this.quiet >= IDLE.sleep) this.quiet = IDLE.pause
  }

  reset(): void {
    this.quiet = 0
    this.amplitude = 0
    this.time = 0
  }

  step(delta: number, isHeld: boolean, isAllowed: boolean): void {
    this.isAllowed = isAllowed
    this.quiet += delta
    const isGrowing = isAllowed && !isHeld && this.quiet > IDLE.pause && this.quiet < IDLE.sleep
    const fade = this.quiet < IDLE_FADE_WINDOW ? IDLE.fade : IDLE.ramp
    this.amplitude = clamp(this.amplitude + (isGrowing ? delta / IDLE.ramp : -delta / fade), 0, 1)
    if (this.amplitude > 0) this.time += delta
  }

  /** Углы и сдвиги от стойки при таком масштабе вида. */
  offsetsAt(zoom: number) {
    const { time } = this
    const amplitude = smoothstep(this.amplitude, 0, 1)
    const swayAmplitude = amplitude * (1 - IDLE_ZOOM_DAMPING * clamp(zoom, 0, 1))
    const sway =
      swayAmplitude *
      (IDLE_SWAY.angle * wave(time, IDLE_SWAY.period) + IDLE_SWAY.slowAngle * wave(time, IDLE_SWAY.slowPeriod))
    const lateSway = swayAmplitude * IDLE_SWAY.angle * wave(time - IDLE_SWAY.headLag, IDLE_SWAY.period)
    const weight = amplitude * wave(time, IDLE_WEIGHT.period)
    const gesture = gestureAt(time)
    const [fist, shrug, tilt] = [0, 1, 2].map((kind) => (gesture.kind === kind ? amplitude * gesture.strength : 0))

    return {
      hips: sway * IDLE_SHARE.hips,
      chest: sway * IDLE_SHARE.chest,
      arm: sway * IDLE_SHARE.arm,
      fore: sway * IDLE_SHARE.fore,
      clothX: sway * IDLE_SHARE.cloth,
      tipX: lateSway * IDLE_SHARE.tip,
      head: (sway + lateSway) / 2,
      nod: amplitude * IDLE_HEAD.angle * wave(time, IDLE_HEAD.nodPeriod),
      tilt: amplitude * IDLE_HEAD.angle * wave(time, IDLE_HEAD.tiltPeriod) + tilt * IDLE_GESTURE.tilt * gesture.side,
      shift: weight * IDLE_WEIGHT.shift,
      roll: weight * IDLE_WEIGHT.roll,
      drop:
        amplitude * IDLE_BREATH.drop * wave(time + IDLE_BREATH.dropLead, IDLE_BREATH.period) +
        Math.abs(weight) * IDLE_WEIGHT.drop,
      breath: amplitude * wave(time, IDLE_BREATH.period),
      fistL: fist * IDLE_GESTURE.fistL,
      fistR: fist * IDLE_GESTURE.fistR,
      shrugL: shrug * IDLE_GESTURE.shrugL,
      shrugR: shrug * IDLE_GESTURE.shrugR,
    }
  }
}

/** Какое мелкое движение идёт: по очереди, начинается через секунду с небольшим и длится около двух. */
const gestureAt = (time: number) => {
  const index = Math.floor(time / IDLE_GESTURE.period)
  const moment = time - index * IDLE_GESTURE.period
  return {
    kind: index % 3,
    strength: smoothstep(moment, 1.2, 1.6) * (1 - smoothstep(moment, 2.1, 3.1)),
    // Сторона и размах каждый раз другие, но не случайные: от −1 до 1
    side: (2 * ((index * 7919) % 97)) / 97 - 1,
  }
}
