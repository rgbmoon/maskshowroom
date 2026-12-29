import { BufferGeometry, Float32BufferAttribute } from 'three'

import { FLOOR_NORMAL_ANGLE, MASK_CENTER_Y, MASK_HEIGHT, MASK_WIDTH, ROOM, ROOM_CORNER_STEPS } from './constants'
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

/**
 * Циклорама без швов: пол, скругление и стена одной поверхностью, лицом к зрителю. Нормали плавно идут от стены к
 * наклонённым нормалям пола.
 */
export const createCyclorama = (): BufferGeometry => {
  const { width, height, floorFront, wallZ, cornerRadius } = ROOM
  const profile: { y: number; z: number; tilt: number }[] = [{ y: 0, z: floorFront, tilt: FLOOR_NORMAL_ANGLE }]
  for (let i = 0; i <= ROOM_CORNER_STEPS; i++) {
    const share = i / ROOM_CORNER_STEPS
    const angle = (share * Math.PI) / 2
    profile.push({
      y: cornerRadius * (1 - Math.cos(angle)),
      z: wallZ + cornerRadius * (1 - Math.sin(angle)),
      tilt: FLOOR_NORMAL_ANGLE * (1 - share),
    })
  }
  profile.push({ y: height, z: wallZ, tilt: 0 })

  const positions = profile.flatMap(({ y, z }) => [-width / 2, y, z, width / 2, y, z])
  const normals = profile.flatMap(({ tilt }) => {
    const normal = [0, Math.sin(tilt), Math.cos(tilt)]
    return [...normal, ...normal]
  })
  const indices = profile.slice(1).flatMap((_, i) => {
    const [left, right, nextLeft, nextRight] = [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 3]
    return [left, right, nextRight, left, nextRight, nextLeft]
  })

  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setIndex(indices)
}
