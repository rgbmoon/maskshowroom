import { MASK_CENTER_Y, MASK_HEIGHT, MASK_WIDTH } from './constants'
import type { Bounds, Placement } from './types'

/** Ставит модель на лицо по габаритам: ноль — лицо на уровне глаз, X вбок, Y вверх, Z вперёд, метры. */
export const placeOnFace = ({ min, max }: Bounds): Placement => {
  const [width, height] = [max[0] - min[0], max[1] - min[1]]
  // У плоской модели одна из сторон нулевая, у пустой — обе
  const scale = Math.min(ratio(MASK_WIDTH, width), ratio(MASK_HEIGHT, height))
  if (!Number.isFinite(scale)) return { scale: 1, position: [0, 0, 0] }

  return {
    scale,
    position: [
      (-(min[0] + max[0]) / 2) * scale,
      MASK_CENTER_Y - ((min[1] + max[1]) / 2) * scale,
      // Изнанка — самая дальняя от зрителя точка
      -min[2] * scale,
    ],
  }
}

const ratio = (target: number, size: number): number => (size > 0 ? target / size : Infinity)
