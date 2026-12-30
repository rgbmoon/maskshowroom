import { Box3, BufferGeometry, Float32BufferAttribute, MathUtils } from 'three'
import type { Object3D } from 'three'

import {
  FLOOR_NORMAL_ANGLE,
  FLOOR_NORMAL_BLEND,
  MASK_CENTER_Y,
  MASK_HEIGHT,
  MASK_SHADOW_MESH,
  MASK_WIDTH,
  ROOM,
} from './constants'
import type { Bounds, Placement, Triple } from './types'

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

/** Поворачивает узел без родителя и считает посадку по габаритам уже повёрнутой модели. */
export const turnAndPlace = (turned: Object3D, rotation: Triple): Placement => {
  const [x, y, z] = rotation.map(MathUtils.degToRad)
  turned.rotation.set(x, y, z, 'XYZ')
  // `Box3` обновляет узлы по одному, а вершинам со скелетом нужны сразу все кости
  turned.updateMatrixWorld(true)

  const { min, max } = boundsOf(turned)
  return placeOnFace({ min: min.toArray(), max: max.toArray() })
}

/** Габариты видимой маски. Копия для тени упрощена: у маски с ней и без неё посадка должна совпасть. */
const boundsOf = (root: Object3D): Box3 => {
  const copy = findShadowCopy(root)
  const parent = copy?.parent
  copy?.removeFromParent()
  const bounds = new Box3().setFromObject(root, true)
  if (copy) parent?.add(copy)
  return bounds
}

/** Лёгкая копия маски, которую сервер кладёт в модель для тени. У лёгких масок и старых файлов её нет. */
export const findShadowCopy = (root: Object3D): Object3D | undefined => root.getObjectByName(MASK_SHADOW_MESH)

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
