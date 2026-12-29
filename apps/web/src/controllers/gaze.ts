import type { StagePointer } from '#src/engine/types'

import { BODY_REST, GAZE, GAZE_DISTANCE, GAZE_FORCE, GAZE_TURN, GAZE_ZOOM_DAMPING, WAVE_STEP } from './constants'
import type { Aim, StageView } from './types'
import { approach, clamp, smoothstep, unwind } from './utils'

/** Взгляд: голова ищет курсор или палец, но не дальше, чем пускает шея, а спиной не следит. */
export class Gaze {
  /** Поворот головы от стоп и наклон вперёд, радианы. */
  yaw = 0
  nod = 0
  isResting = true

  private turn = 0

  /** Возвращает голову в стойку над стопами, повёрнутыми на `turn`. */
  reset(turn: number): void {
    this.yaw = 0
    this.nod = 0
    this.isResting = true
    this.turn = turn
  }

  /** Стопы внутри кадра двигались равномерно, и голова всё это время держала точку. */
  step(delta: number, view: StageView, pointer: StagePointer): void {
    const from = this.turn
    this.turn = view.turn
    const count = Math.ceil(delta / WAVE_STEP)
    for (let i = 1; i <= count; i++) {
      this.turnTo(aimAt(pointer, view, from + ((view.turn - from) * i) / count), delta / count)
    }
  }

  private turnTo({ yaw, nod, rate }: Aim, step: number): void {
    const share = approach(rate, step)
    this.yaw += (yaw - this.yaw) * share
    this.nod += (nod - this.nod) * share
    this.isResting = Math.hypot(yaw - this.yaw, nod - this.nod) < BODY_REST.distance
  }
}

const NOWHERE: Aim = { yaw: 0, nod: 0, rate: GAZE.returnRate }

/** Куда повернуть голову, чтобы она смотрела на точку, когда стопы повёрнуты на `turn`. */
const aimAt = ({ point, isTouch }: StagePointer, { zoom, face, height }: StageView, turn: number): Aim => {
  const angle = unwind(turn)
  const force =
    (isTouch ? GAZE_FORCE.touch : GAZE_FORCE.cursor) *
    (1 - GAZE_ZOOM_DAMPING * clamp(zoom, 0, 1)) *
    (1 - smoothstep(Math.abs(angle), GAZE_TURN.from, GAZE_TURN.to))
  if (!point || force === 0) return NOWHERE

  const toPoint = Math.atan((point.x - face.x) / (height * GAZE_DISTANCE.yaw))
  const yaw = clamp(toPoint, -GAZE_DISTANCE.yawMax, GAZE_DISTANCE.yawMax) - angle
  const nod = Math.atan((point.y - face.y) / (height * GAZE_DISTANCE.nod)) * GAZE_DISTANCE.nodShare
  return {
    yaw: clamp(yaw, -GAZE.yaw, GAZE.yaw) * force,
    nod: clamp(nod, -GAZE.up, GAZE.down) * force,
    rate: GAZE.rate,
  }
}
