import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  RedFormat,
  RepeatWrapping,
} from 'three'

import {
  FABRIC_BUMP,
  FLOOR_NORMAL_ANGLE,
  FLOOR_NORMAL_BLEND,
  GRAIN_LAYERS,
  MASK_CENTER_Y,
  MASK_HEIGHT,
  MASK_WIDTH,
  ROOM,
} from './constants'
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
 * Циклорама без швов: пол, скругление и стена одной поверхностью, лицом к зрителю. Нормали поворачиваются от пола к стене
 * плавно и на отрезке шире самого скругления: там, где поворот начинается или обрывается резко, глаз видит линию.
 */
export const createCyclorama = (): BufferGeometry => {
  const { width, height, floorFront } = ROOM
  const { from, to, steps } = FLOOR_NORMAL_BLEND
  const profile = [
    { y: 0, z: floorFront, tilt: FLOOR_NORMAL_ANGLE },
    ...Array.from({ length: steps + 1 }, (_, i) => ({
      ...roomPointAt(MathUtils.lerp(from, to, i / steps)),
      tilt: FLOOR_NORMAL_ANGLE * (1 - MathUtils.smootherstep(i / steps, 0, 1)),
    })),
    { y: height, z: ROOM.wallZ, tilt: 0 },
  ]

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

/** Точка на профиле комнаты. `way` — путь от начала скругления: меньше нуля — пол, после скругления — стена. */
const roomPointAt = (way: number): { y: number; z: number } => {
  const { wallZ, cornerRadius: radius } = ROOM
  const angle = way / radius
  if (angle < 0) return { y: 0, z: wallZ + radius - way }
  if (angle > Math.PI / 2) return { y: radius + way - (radius * Math.PI) / 2, z: wallZ }
  return { y: radius * (1 - Math.cos(angle)), z: wallZ + radius * (1 - Math.sin(angle)) }
}

/** Рельеф ткани: шум нескольких размеров, каждый раз один и тот же. */
export const createGrain = (): DataTexture => {
  const { size } = FABRIC_BUMP
  let seed = 7
  const noise = Array.from({ length: size * size }, () => {
    seed = (seed * 16807) % 2147483647
    return 90 + (seed % 120)
  })
  const at = (x: number, y: number) => noise[(y % size) * size + (x % size)]
  /** Шум, растянутый в `step` раз: повторяется вместе с картинкой, поэтому шва на ткани нет. */
  const layerAt = (x: number, y: number, step: number): number => {
    const cells = size / step
    const [column, row] = [Math.floor(x / step), Math.floor(y / step)]
    const [right, down] = [(column + 1) % cells, (row + 1) % cells]
    const [shareX, shareY] = [(x % step) / step, (y % step) / step]
    return MathUtils.lerp(
      MathUtils.lerp(at(column, row), at(right, row), shareX),
      MathUtils.lerp(at(column, down), at(right, down), shareX),
      shareY
    )
  }

  const heights = Uint8Array.from(noise, (_, i) =>
    GRAIN_LAYERS.reduce((sum, { step, weight }) => sum + weight * layerAt(i % size, Math.floor(i / size), step), 0)
  )
  const texture = new DataTexture(heights, size, size, RedFormat)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
