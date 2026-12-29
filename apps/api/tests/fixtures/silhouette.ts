import type { vec3 } from '@gltf-transform/core'

/** Тень на плоскости: единица там, куда свет не дошёл. */
export interface Silhouette {
  side: number
  cells: Uint8Array
}

/** Откуда светит лампа сцены: спереди, слева и чуть снизу. */
export const LAMP: vec3 = [3, 0.6, -4.5]

/** Тень треугольников от далёкой лампы. Направление света — куда он идёт. Одна картинка охватывает квадрат `size`. */
export const castShadow = (
  triangles: vec3[][],
  { direction = LAMP, size = 3.2, side = 640 }: { direction?: vec3; size?: number; side?: number } = {}
): Silhouette => {
  const cells = new Uint8Array(side * side)
  const project = ([x, y, z]: vec3): [number, number] => {
    const way = -z / direction[2]
    return [((x + way * direction[0]) / size + 0.5) * side, ((y + way * direction[1]) / size + 0.5) * side]
  }

  for (const triangle of triangles) {
    const [[ax, ay], [bx, by], [cx, cy]] = triangle.map(project)
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (area === 0) continue
    const [left, right] = [Math.floor(Math.min(ax, bx, cx)), Math.ceil(Math.max(ax, bx, cx))]
    const [bottom, top] = [Math.floor(Math.min(ay, by, cy)), Math.ceil(Math.max(ay, by, cy))]
    for (let row = Math.max(0, bottom); row < Math.min(side, top); row++) {
      for (let column = Math.max(0, left); column < Math.min(side, right); column++) {
        const [x, y] = [column + 0.5, row + 0.5]
        const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area
        const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area
        if (u >= 0 && v >= 0 && u + v <= 1) cells[row * side + column] = 1
      }
    }
  }

  return { side, cells }
}

/** Доля тени, которая у двух картинок не совпала. */
export const differenceOf = (a: Silhouette, b: Silhouette): number => {
  const dark = a.cells.reduce((sum, value) => sum + value, 0)
  return a.cells.reduce((sum, value, i) => sum + (value ^ b.cells[i]), 0) / dark
}

/** Площади светлых пятен внутри тени в точках картинки, от большего к меньшему: у маски это глаза. */
export const listHoles = ({ side, cells }: Silhouette): number[] => {
  const seen = Uint8Array.from(cells)
  const holes: number[] = []

  for (let start = 0; start < seen.length; start++) {
    if (seen[start]) continue
    seen[start] = 1
    const queue = [start]
    let isEnclosed = true
    for (const cell of queue) {
      const column = cell % side
      if (column === 0 || column === side - 1 || cell < side || cell >= side * (side - 1)) {
        isEnclosed = false
        continue
      }
      for (const next of [cell - 1, cell + 1, cell - side, cell + side]) {
        if (seen[next]) continue
        seen[next] = 1
        queue.push(next)
      }
    }
    if (isEnclosed) holes.push(queue.length)
  }

  return holes.sort((a, b) => b - a)
}
