import { MIN_SCALE } from './constants'
import type { Triple } from './types'

interface NodeTransform {
  matrix?: number[]
  scale?: Triple
}

const AXES: readonly Triple[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]

/**
 * Заменяет нулевой масштаб, которым прячут и сплющивают объекты, на неотличимый от нуля. Иначе поворот узла при
 * разложении матрицы станет нечислом и потеряется.
 */
export const withoutZeroScale = <T extends NodeTransform>(node: T): T => ({
  ...node,
  ...(node.scale && { scale: node.scale.map((value) => (Math.abs(value) < MIN_SCALE ? MIN_SCALE : value)) }),
  ...(node.matrix && { matrix: restoreAxes(node.matrix) }),
})

/** Нулевые столбцы матрицы заменяет короткими, перпендикулярными остальным: поворот остаётся прежним. */
const restoreAxes = (matrix: number[]): number[] => {
  const axes = [0, 4, 8].map((start): Triple => [matrix[start], matrix[start + 1], matrix[start + 2]])
  const known = axes.filter((axis) => Math.hypot(...axis) >= MIN_SCALE).map(normalize)
  if (known.length === 3) return matrix

  const result = [...matrix]
  for (const [i, axis] of axes.entries()) {
    if (Math.hypot(...axis) >= MIN_SCALE) continue

    const unit = findPerpendicular(known)
    known.push(unit)
    for (let row = 0; row < 3; row++) result[i * 4 + row] = unit[row] * MIN_SCALE
  }

  return result
}

/** Единичный вектор, перпендикулярный всем данным: их не больше двух. */
const findPerpendicular = ([a, b]: (Triple | undefined)[]): Triple => {
  if (!a) return AXES[0]

  // Самое длинное произведение — с осью, которая дальше всего от `a`
  const candidates = (b ? [b] : AXES).map((axis) => cross(a, axis))
  return normalize(candidates.reduce((best, next) => (Math.hypot(...next) > Math.hypot(...best) ? next : best)))
}

const cross = (a: Triple, b: Triple): Triple => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

const normalize = (vector: Triple): Triple => {
  const length = Math.hypot(...vector)
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}
