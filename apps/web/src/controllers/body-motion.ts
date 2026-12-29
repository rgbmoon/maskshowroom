import type { StagePointer } from '#src/engine/types'
import type { BodyOffsets } from '#src/views/types'

import { BodyWave } from './body-wave'
import { FRONT_HEEL_SHARE, NECK_LIMIT, NOD, NOD_LIMIT, ROLL_SHARE } from './constants'
import { Gaze } from './gaze'
import { Idle } from './idle'
import type { StageView } from './types'
import { clamp, restAt, spring } from './utils'

/** Живое тело: волна от поворота, покой, взгляд и кивок вместе. Стопы поворачивает камера, здесь — всё остальное. */
export class BodyMotion {
  private readonly wave = new BodyWave()
  private readonly idle = new Idle()
  private readonly gaze = new Gaze()
  private nodding = restAt(0)
  private zoom = 0

  /** Что-то ещё в пути: нужен каждый кадр. */
  get isMoving(): boolean {
    return !this.wave.isResting || !this.gaze.isResting || this.nodding.value !== 0 || this.nodding.velocity !== 0
  }

  get isAsleep(): boolean {
    return this.idle.isAsleep
  }

  get offsets(): BodyOffsets {
    const { wave, gaze } = this
    const { arm, fore, lead, heel, ...body } = wave.offsets
    const idle = this.idle.offsetsAt(this.zoom)
    const chest = body.chest + idle.chest
    const toHead = lead + gaze.yaw + idle.head - chest
    return {
      ...body,
      hips: body.hips + idle.hips,
      chest,
      head: chest + clamp(toHead, -NECK_LIMIT, NECK_LIMIT),
      nod: clamp(gaze.nod + this.nodding.value + idle.nod, NOD_LIMIT.min, NOD_LIMIT.max),
      tilt: idle.tilt + body.roll * ROLL_SHARE.tilt,
      lean: Math.abs(body.roll) * ROLL_SHARE.lean,
      roll: body.roll + idle.roll,
      shift: body.shift + idle.shift,
      drop: body.drop + idle.drop,
      breath: idle.breath,
      shrugL: idle.shrugL,
      shrugR: idle.shrugR,
      armL: arm + idle.arm,
      armR: arm + idle.arm,
      foreL: fore + idle.fore,
      foreR: fore + idle.fore,
      fistL: idle.fistL,
      fistR: idle.fistR,
      heel,
      heelF: heel * FRONT_HEEL_SHARE,
      clothX: body.clothX + idle.clothX,
      tipX: body.tipX + idle.tipX,
    }
  }

  /** Ставит тело в стойку над стопами, повёрнутыми на `turn`, и начинает отсчёт покоя заново. */
  reset(turn: number): void {
    this.wave.park(turn)
    this.idle.reset()
    this.gaze.reset(turn)
    this.nodding = restAt(0)
  }

  /** Посетитель что-то сделал: покой гаснет. */
  touch(): void {
    this.idle.touch()
  }

  /** Посетитель водит курсором: спящая фигура просыпается. */
  wake(): void {
    this.idle.wake()
  }

  /** Кивает: на лице новая маска. */
  nod(): void {
    this.nodding = { ...this.nodding, velocity: this.nodding.velocity + NOD.push }
    this.wave.dip(NOD.drop)
  }

  /** Без `isIdleAllowed` фигура только отвечает на действия, а в покое стоит. */
  step(delta: number, view: StageView, pointer: StagePointer, isIdleAllowed = true): void {
    this.zoom = view.zoom
    this.wave.step(view.turn, delta)
    this.gaze.step(delta, view, pointer)
    this.idle.step(delta, pointer.isHeld, isIdleAllowed)
    this.nodding = spring(this.nodding, 0, NOD.stiffness, delta)
  }
}
