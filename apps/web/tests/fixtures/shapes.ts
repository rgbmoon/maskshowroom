import { BufferGeometry, Float32BufferAttribute } from 'three'

const COLUMNS = 72
const ROWS = 72
const THICKNESS = 0.12

const EYE = { x: 0.36, y: 0.16, width: 0.19, height: 0.12 }

const isEye = (x: number, y: number) => ((Math.abs(x) - EYE.x) / EYE.width) ** 2 + ((y - EYE.y) / EYE.height) ** 2 < 1

const isFace = (x: number, y: number) => Math.abs(x) ** 2.4 + Math.abs(y) ** 2.4 < 1 && !isEye(x, y)

/** Выпуклость лица и нос. */
const depthAt = (x: number, y: number) =>
  0.75 - 0.75 * (0.6 * x * x + 0.4 * y * y) + 0.35 * Math.exp(-((x / 0.14) ** 2) - ((y + 0.1) / 0.25) ** 2)

/**
 * Личина с двумя сквозными глазами в кубе от -1 до 1, лицом к +Z: тонкое замкнутое тело, а с `isShell` — только
 * лицевая поверхность, без толщины и изнанки.
 */
export const createFaceShape = ({ isShell = false } = {}): BufferGeometry => {
  const positions: number[] = []
  const indices: number[] = []
  const isFilled = (column: number, row: number) =>
    column >= 0 &&
    row >= 0 &&
    column < COLUMNS &&
    row < ROWS &&
    isFace(((column + 0.5) / COLUMNS) * 2 - 1, ((row + 0.5) / ROWS) * 2 - 1)

  const addVertex = (column: number, row: number, isBack: boolean) => {
    const [x, y] = [(column / COLUMNS) * 2 - 1, (row / ROWS) * 2 - 1]
    positions.push(x, y, Math.max(-1 + THICKNESS, depthAt(x, y)) - (isBack ? THICKNESS : 0))
    return positions.length / 3 - 1
  }

  /** Углы — против часовой стрелки, если смотреть снаружи. */
  const addQuad = ([a, b, c, d]: number[]) => indices.push(a, b, c, a, c, d)

  // Общие вершины внутри каждой стороны дают гладкие нормали
  const grids = [false, true].map((isBack) =>
    Array.from({ length: (COLUMNS + 1) * (ROWS + 1) }, (_, i) =>
      addVertex(i % (COLUMNS + 1), Math.floor(i / (COLUMNS + 1)), isBack)
    )
  )

  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      if (!isFilled(column, row)) continue

      const corners = [
        [column, row],
        [column + 1, row],
        [column + 1, row + 1],
        [column, row + 1],
      ]
      const [front, back] = grids.map((grid) => corners.map(([x, y]) => grid[y * (COLUMNS + 1) + x]))
      addQuad(front)
      if (isShell) continue
      addQuad([...back].reverse())

      const neighbours = [
        isFilled(column, row - 1),
        isFilled(column + 1, row),
        isFilled(column, row + 1),
        isFilled(column - 1, row),
      ]
      neighbours.forEach((filled, side) => {
        if (filled) return
        const [[x1, y1], [x2, y2]] = [corners[side], corners[(side + 1) % 4]]
        addQuad([addVertex(x1, y1, true), addVertex(x2, y2, true), addVertex(x2, y2, false), addVertex(x1, y1, false)])
      })
    }
  }

  const shape = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('uv', new Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2))
    .setIndex(indices)
  shape.computeVertexNormals()
  return shape
}
