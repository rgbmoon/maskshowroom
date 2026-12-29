import { Logger, WebIO } from '@gltf-transform/core'
import type { Document, Node, vec3 } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'

import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

/** Читает готовый GLB библиотекой, мимо проверок приложения: так его увидит браузер. */
export const readModel = async (glb: Uint8Array): Promise<Document> => {
  await MeshoptDecoder.ready
  return new WebIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
    .readBinary(glb)
}

/** Видимые треугольники сцены: по три точки в координатах сцены. */
export const listTriangles = (document: Document): vec3[][] =>
  trianglesOf(
    document
      .getRoot()
      .listNodes()
      .filter((node) => node.getName() !== SHADOW_NODE_NAME)
  )

/** Треугольники копии для тени; копии нет — пусто. */
export const listShadowTriangles = (document: Document): vec3[][] =>
  trianglesOf(
    document
      .getRoot()
      .listNodes()
      .filter((node) => node.getName() === SHADOW_NODE_NAME)
  )

const trianglesOf = (nodes: Node[]): vec3[][] => {
  const triangles: vec3[][] = []

  for (const node of nodes) {
    const m = node.getWorldMatrix()
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const position = primitive.getAttribute('POSITION')
      const indices = primitive.getIndices()
      if (!position) throw new Error('no positions')

      const points = Array.from({ length: indices?.getCount() ?? position.getCount() }, (_, i): vec3 => {
        const [x, y, z] = position.getElement<number[]>(indices ? indices.getScalar(i) : i, [])
        return [
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ]
      })
      for (let i = 0; i < points.length; i += 3) triangles.push(points.slice(i, i + 3))
    }
  }

  return triangles
}

/**
 * Площади, обведённые краями поверхности, на плоскости XY: у личины это внешний край и прорези глаз. Разошедшийся шов
 * или стык частей дал бы лишний край.
 */
export const listBorders = (triangles: vec3[][]): number[] => {
  const keyOf = (point: vec3): string => point.map((value) => value.toFixed(5)).join()
  const points = new Map<string, vec3>()
  /** Рёбра без пары: у внутреннего ребра есть встречное. */
  const edges = new Map<string, [string, string]>()

  for (const triangle of triangles) {
    const keys = triangle.map((point) => {
      const key = keyOf(point)
      points.set(key, point)
      return key
    })
    if (new Set(keys).size < 3) continue
    keys.forEach((from, i) => {
      const to = keys[(i + 1) % 3]
      if (!edges.delete(`${to};${from}`)) edges.set(`${from};${to}`, [from, to])
    })
  }

  const next = new Map(edges.values())
  const areas: number[] = []
  while (next.size > 0) {
    const [start] = next.keys()
    let area = 0
    for (let from = start, to = next.get(from); to !== undefined; from = to, to = next.get(from)) {
      const [[ax, ay], [bx, by]] = [points.get(from)!, points.get(to)!]
      area += (ax * by - bx * ay) / 2
      next.delete(from)
    }
    areas.push(Math.abs(area))
  }

  return areas.sort((a, b) => a - b)
}
