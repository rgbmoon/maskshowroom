import type { Surface } from './masks'

/** Прорезь глаза — эллипс в единицах личины. */
const EYE = { x: 0.36, y: 0.16, width: 0.19, height: 0.1 }

/** Меньше нуля внутри личины: край и обе прорези — нулевые линии. */
const outline = (x: number, y: number): number =>
  Math.max(
    x ** 2 / 0.85 ** 2 + y ** 2 / 0.98 ** 2 - 1,
    1 - ((Math.abs(x) - EYE.x) / EYE.width) ** 2 - ((y - EYE.y) / EYE.height) ** 2
  )

/** Площадь двух прорезей на плоскости лица. */
export const EYES_AREA = 2 * Math.PI * EYE.width * EYE.height

/** Выпуклость, нос и резьба: глубина личины в точке. */
export const faceDepth = (x: number, y: number): number =>
  0.55 -
  0.45 * x * x -
  0.3 * y * y +
  0.3 * Math.exp(-((x / 0.13) ** 2) - ((y + 0.12) / 0.24) ** 2) +
  0.012 * Math.sin(26 * Math.hypot(x, y - 0.45)) +
  0.004 * Math.sin(70 * x + 9 * Math.sin(6 * y))

const STEP = 1e-4

/** Сдвигает точку с лестницы клеток на ближайшую линию края. */
const toOutline = (x: number, y: number): [number, number] => {
  let point: [number, number] = [x, y]
  for (let i = 0; i < 4; i++) {
    const [px, py] = point
    const value = outline(px, py)
    const dx = (outline(px + STEP, py) - value) / STEP
    const dy = (outline(px, py + STEP) - value) / STEP
    const step = value / (dx * dx + dy * dy)
    point = [px - dx * step, py - dy * step]
  }
  return point
}

/**
 * Личина с двумя прорезями глаз, без толщины: `cells` клеток на сторону, треугольников около `1,2 × cells²`. Развёртка
 * плоская, а с `hasSeam` разрезана посередине лица на два куска.
 */
export const createFace = ({ cells = 64, hasSeam = false } = {}): Surface => {
  const side = cells + 1
  const at = (i: number): number => (i / cells) * 2 - 1
  const isFilled = (column: number, row: number): boolean =>
    column >= 0 && row >= 0 && column < cells && row < cells && outline(at(column + 0.5), at(row + 0.5)) < 0

  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  const known = new Map<number, number>()

  const vertexAt = (column: number, row: number, isRight: boolean): number => {
    const key = (row * side + column) * 2 + Number(hasSeam && isRight)
    const existing = known.get(key)
    if (existing !== undefined) return existing

    const isEdge = [0, 1].some((dx) => [0, 1].some((dy) => !isFilled(column - dx, row - dy)))
    const [x, y] = isEdge ? toOutline(at(column), at(row)) : [at(column), at(row)]
    const dx = (faceDepth(x + STEP, y) - faceDepth(x - STEP, y)) / (2 * STEP)
    const dy = (faceDepth(x, y + STEP) - faceDepth(x, y - STEP)) / (2 * STEP)
    const length = Math.hypot(dx, dy, 1)

    position.push(x, y, faceDepth(x, y))
    normal.push(-dx / length, -dy / length, 1 / length)
    uv.push(...uvAt(x, y, hasSeam && isRight))
    known.set(key, known.size)
    return known.size - 1
  }

  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      if (!isFilled(column, row)) continue

      const isRight = column >= cells / 2
      const [a, b, c, d] = [
        vertexAt(column, row, isRight),
        vertexAt(column + 1, row, isRight),
        vertexAt(column + 1, row + 1, isRight),
        vertexAt(column, row + 1, isRight),
      ]
      indices.push(a, b, c, a, c, d)
    }
  }

  return {
    position: Float32Array.from(position),
    normal: Float32Array.from(normal),
    uv: Float32Array.from(uv),
    indices: Uint32Array.from(indices),
  }
}

/** Точка развёртки, растянутой неровно, как у настоящей. Правый кусок разрезанной повёрнут: на шве половины не совпадают. */
export const uvAt = (x: number, y: number, isTurned = false): [number, number] => {
  const [u, v] = [(x + 0.06 * Math.sin(5 * y) + 1.1) / 2.3, (y + 0.05 * Math.sin(6 * x) + 1.1) / 2.3]
  return isTurned ? [v, 1 - u] : [u, v]
}

/** Каждый треугольник со своими вершинами и плоской нормалью: так выгружают модели для печати. */
export const toFacets = ({ position, uv, indices }: Surface): Surface => {
  const pick = (source: Float32Array, size: number): Float32Array => {
    const result = new Float32Array(indices.length * size)
    indices.forEach((index, i) => result.set(source.subarray(index * size, index * size + size), i * size))
    return result
  }
  const corners = pick(position, 3)
  const normal = new Float32Array(corners.length)

  for (let i = 0; i < corners.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = corners.subarray(i, i + 9)
    const [ux, uy, uz, vx, vy, vz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az]
    const cross = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const length = Math.hypot(...cross) || 1
    for (let corner = 0; corner < 3; corner++)
      normal.set(
        cross.map((value) => value / length),
        i + corner * 3
      )
  }

  return { position: corners, normal, uv: pick(uv, 2), indices: Uint32Array.from(indices.keys()) }
}

/** Делит сетку на две части по середине лица. У каждой свои вершины: на стыке они только совпадают. */
export const splitFace = ({ position, normal, uv, indices }: Surface): Surface[] =>
  [false, true].map((isRight) => {
    const kept: number[] = []
    for (let i = 0; i < indices.length; i += 3) {
      const corners = indices.subarray(i, i + 3)
      const middle = corners.reduce((sum, index) => sum + position[index * 3], 0)
      if (middle > 0 === isRight) kept.push(...corners)
    }
    const vertices = [...new Set(kept)]
    const numbers = new Map(vertices.map((vertex, i) => [vertex, i]))
    const pick = (source: Float32Array, size: number): Float32Array =>
      Float32Array.from(vertices.flatMap((vertex) => [...source.subarray(vertex * size, vertex * size + size)]))

    return {
      position: pick(position, 3),
      normal: pick(normal, 3),
      uv: pick(uv, 2),
      indices: Uint32Array.from(kept, (vertex) => numbers.get(vertex)!),
    }
  })
