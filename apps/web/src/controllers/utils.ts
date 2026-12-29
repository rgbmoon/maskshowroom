import { PLAN_ZOOM, ZOOM_MAX, ZOOM_MIN } from '#src/stores/view-constants'
import { MASK_CENTER_Y } from '#src/views/constants'

import {
  ASPECT_MIN,
  CAMERA_DISTANCE_MIN,
  CAMERA_FLOOR_MIN,
  CAMERA_FOV,
  DETAIL_SHARE_MAX,
  FACE_HEIGHT,
  FACE_SHIFT,
  FRAME_HEIGHT,
  HEAD_AIR,
  HEAD_TOP,
  PORTRAIT_ASPECT,
  REST_DISTANCE,
} from './constants'
import type { Frame, Motion, Size, Viewport } from './types'

/** Зона, свободная от интерфейса: кадр строится в ней. */
export const freeZone = ({ width, height, insets }: Viewport): Size => ({
  width: Math.max(1, width - insets.left - insets.right),
  height: Math.max(1, height - insets.top - insets.bottom),
})

export const isPortrait = (aspect: number): boolean => aspect < PORTRAIT_ASPECT

/** Кадры общего, близкого и крупного планов и предела, по возрастанию масштаба с шагом 1. */
const framesOf = (aspect: number): Frame[] => {
  const [full, close, detail] = heightsOf(Math.max(ASPECT_MIN, aspect))
  const closeAir = isPortrait(aspect) ? HEAD_AIR.portrait : HEAD_AIR.wide
  const fullAir = HEAD_AIR.fullShare * (full - FACE_HEIGHT - HEAD_TOP)
  const shift = FACE_SHIFT.share * clamp((aspect - PORTRAIT_ASPECT) / (FACE_SHIFT.fullAspect - PORTRAIT_ASPECT), 0, 1)

  return [
    { height: full, centerY: HEAD_TOP + fullAir - full / 2, shift, fullShare: 1 },
    { height: close, centerY: HEAD_TOP + closeAir - close / 2, shift, fullShare: 0 },
    { height: detail, centerY: MASK_CENTER_Y, shift: 0, fullShare: 0 },
    { height: FRAME_HEIGHT.limit, centerY: MASK_CENTER_Y, shift: 0, fullShare: 0 },
  ]
}

const heightsOf = (aspect: number): [number, number, number] => {
  const { wide, portrait } = FRAME_HEIGHT
  if (!isPortrait(aspect)) return [wide.full, wide.close, wide.detail]

  const byWidth = ({ width, min, max }: { width: number; min: number; max: number }) => clamp(width / aspect, min, max)
  const close = byWidth(portrait.close)
  return [byWidth(portrait.full), close, Math.min(byWidth(portrait.detail), close * DETAIL_SHARE_MAX)]
}

/**
 * Кадр для любого масштаба. Высота между планами меняется в логарифме, поэтому приближение идёт ровно, а середина и
 * сдвиг — вместе с самой высотой: одна точка экрана при этом стоит на месте.
 */
export const frameAt = (zoom: number, aspect: number): Frame => {
  const frames = framesOf(aspect)
  const position = clamp(zoom, ZOOM_MIN, ZOOM_MAX) - ZOOM_MIN
  const index = Math.min(frames.length - 2, Math.floor(position))
  const [from, to] = [frames[index], frames[index + 1]]

  const height = from.height * (to.height / from.height) ** (position - index)
  const share = (from.height - height) / (from.height - to.height)
  return {
    height,
    centerY: from.centerY + (to.centerY - from.centerY) * share,
    shift: from.shift + (to.shift - from.shift) * share,
    fullShare: from.fullShare + (to.fullShare - from.fullShare) * share,
  }
}

/** Масштаб, при котором кадр такой высоты: обратная к `frameAt`. */
export const zoomAt = (height: number, aspect: number): number => {
  const heights = framesOf(aspect).map((frame) => frame.height)
  const next = heights.findIndex((edge) => edge <= height)
  if (next === 0) return ZOOM_MIN
  if (next === -1) return ZOOM_MAX
  const [from, to] = [heights[next - 1], heights[next]]
  return ZOOM_MIN + next - 1 + Math.log(from / height) / Math.log(from / to)
}

/** Расстояние от камеры до лица и угол обзора, градусы, при которых у лица видна такая высота. */
export const lensFor = (height: number): { distance: number; fov: number } => {
  const distance = Math.max(CAMERA_DISTANCE_MIN, height / (2 * Math.tan((CAMERA_FOV * Math.PI) / 360)))
  return { distance, fov: (Math.atan(height / 2 / distance) * 360) / Math.PI }
}

/** Наклон, при котором камера опускается до самого пола. */
export const lowestTilt = ({ height, centerY }: Frame): number => {
  const { distance } = lensFor(height)
  const drop = (CAMERA_FLOOR_MIN - FACE_HEIGHT) / Math.hypot(distance, centerY)
  return Math.asin(Math.max(-1, drop)) - Math.atan2(centerY, distance)
}

/** Скорость поворота за пальцем, радианы на пиксель: меньшая сторона экрана — пол-оборота, вблизи меньше. */
export const turnRate = ({ width, height }: Size, zoom: number, damping: number): number =>
  Math.PI / Math.min(width, height) / (1 + damping * Math.max(PLAN_ZOOM.close, zoom))

/** Шаг пружины с критическим затуханием. Решение точное: от частоты кадров не зависит. */
export const spring = ({ value, velocity }: Motion, target: number, stiffness: number, delta: number): Motion => {
  const distance = value - target
  const pull = velocity + stiffness * distance
  const decay = Math.exp(-stiffness * delta)
  return settle(
    {
      value: target + (distance + pull * delta) * decay,
      velocity: (velocity - stiffness * pull * delta) * decay,
    },
    target,
    stiffness
  )
}

/** Шаг инерции: скорость падает экспонентой, и движение заканчивается ровно в `target`. */
export const glide = ({ value }: Motion, target: number, friction: number, delta: number): Motion => {
  const distance = (value - target) * Math.exp(-friction * delta)
  return settle({ value: target + distance, velocity: -friction * distance }, target, friction)
}

/** Плавный предел: у края звено тяжелеет, а не упирается. */
export const soften = (value: number, limit: number): number => limit * Math.tanh(value / limit)

/** Доля пути, которую показатель со скоростью `rate`, 1/с, проходит к цели за шаг. */
export const approach = (rate: number, delta: number): number => 1 - Math.exp(-rate * delta)

/** Плавный переход от 0 до 1 между `from` и `to`. */
export const smoothstep = (value: number, from: number, to: number): number => {
  const share = clamp((value - from) / (to - from), 0, 1)
  return share * share * (3 - 2 * share)
}

/** Синус с периодом в секундах. */
export const wave = (time: number, period: number): number => Math.sin((2 * Math.PI * time) / period)

/** Угол без полных оборотов, от −π до π. */
export const unwind = (angle: number): number => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI))

const settle = (motion: Motion, target: number, rate: number): Motion => {
  const isResting = Math.abs(motion.value - target) < REST_DISTANCE && Math.abs(motion.velocity) < REST_DISTANCE * rate
  return isResting ? restAt(target) : motion
}

export const restAt = (value: number): Motion => ({ value, velocity: 0 })

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
