import type { Surface } from './masks'

/** Узкая прорезь глаза в единицах маски: на маске в 25 см — щель 40 × 7 мм. */
const SLIT = { x: 0.36, y: 0.16, width: 0.16, height: 0.028 }
/** Толщина стенки: около 3 мм. */
const THICKNESS = 0.024

const isSlit = (x: number, y: number): boolean =>
  ((Math.abs(x) - SLIT.x) / SLIT.width) ** 2 + ((y - SLIT.y) / SLIT.height) ** 2 < 1

const isFilledAt = (x: number, y: number): boolean => x ** 2 / 0.8 ** 2 + y ** 2 / 0.95 ** 2 < 1 && !isSlit(x, y)

const depthAt = (x: number, y: number): number =>
  0.5 -
  0.5 * x * x -
  0.25 * y * y +
  0.35 * Math.exp(-((x / 0.12) ** 2) - ((y + 0.15) / 0.22) ** 2) +
  0.01 * Math.sin(40 * y + 8 * Math.cos(4 * x))

type Point = readonly [number, number, number]

/**
 * Рогатая маска с толщиной: замкнутое тело с двумя узкими сквозными прорезями, рогами и тонкими ушами. Треугольников
 * около `5 × cells²`.
 */
export const createOni = ({ cells = 120 } = {}): Surface => {
  const position: number[] = []
  const indices: number[] = []
  const known = new Map<string, number>()
  const vertexAt = (point: Point): number => {
    const key = point.map((value) => value.toFixed(6)).join()
    const existing = known.get(key)
    if (existing !== undefined) return existing
    position.push(...point)
    known.set(key, known.size)
    return known.size - 1
  }
  const addQuad = (a: Point, b: Point, c: Point, d: Point): void => {
    const [i, j, k, l] = [a, b, c, d].map(vertexAt)
    indices.push(i, j, k, i, k, l)
  }

  const at = (i: number): number => (i / cells) * 2 - 1
  const isFilled = (column: number, row: number): boolean => isFilledAt(at(column + 0.5), at(row + 0.5))
  const pointAt = (column: number, row: number, isBack: boolean): Point => {
    const [x, y] = [at(column), at(row)]
    return [x, y, depthAt(x, y) - (isBack ? THICKNESS : 0)]
  }

  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      if (!isFilled(column, row)) continue
      const corners = [
        [column, row],
        [column + 1, row],
        [column + 1, row + 1],
        [column, row + 1],
      ] as const
      const [a, b, c, d] = corners.map(([x, y]) => pointAt(x, y, false))
      const [e, f, g, h] = corners.map(([x, y]) => pointAt(x, y, true))
      addQuad(a, b, c, d)
      addQuad(h, g, f, e)
      if (!isFilled(column, row - 1)) addQuad(e, f, b, a)
      if (!isFilled(column + 1, row)) addQuad(f, g, c, b)
      if (!isFilled(column, row + 1)) addQuad(g, h, d, c)
      if (!isFilled(column - 1, row)) addQuad(h, e, a, d)
    }
  }

  // Трубка вдоль дуги: рог сходится в остриё, ухо — сплющенная трубка
  const addTube = (path: (t: number) => Point, radius: (t: number) => number, flatness: number): void => {
    const [rings, sides] = [cells, Math.ceil(cells / 2)]
    const pointOn = (ring: number, side: number): Point => {
      const t = ring / rings
      const angle = ((side % sides) / sides) * 2 * Math.PI
      const [x, y, z] = path(t)
      return [x + radius(t) * Math.cos(angle), y, z + radius(t) * flatness * Math.sin(angle)]
    }
    for (let ring = 0; ring < rings; ring++) {
      for (let side = 0; side < sides; side++) {
        addQuad(pointOn(ring, side), pointOn(ring + 1, side), pointOn(ring + 1, side + 1), pointOn(ring, side + 1))
      }
    }
  }
  for (const side of [-1, 1]) {
    addTube(
      (t) => [side * (0.4 + 0.25 * t * t), 0.7 + 0.7 * t, 0.2 + 0.2 * Math.sin(3 * t)],
      (t) => 0.09 * (1 - t),
      1
    )
    addTube(
      (t) => [side * (0.8 + 0.1 * t), 0.05 + 0.4 * t, 0.1 - 0.1 * t],
      (t) => 0.12 * Math.sin(Math.PI * Math.min(1, 0.15 + 0.85 * t)),
      0.12
    )
  }

  const vertices = position.length / 3
  return {
    position: Float32Array.from(position),
    normal: Float32Array.from({ length: vertices * 3 }, (_, i) => +(i % 3 === 2)),
    uv: new Float32Array(vertices * 2),
    indices: Uint32Array.from(indices),
  }
}
