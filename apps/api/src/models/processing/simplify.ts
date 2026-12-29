import { Primitive } from '@gltf-transform/core'
import type { Accessor, Document, Mesh, Node } from '@gltf-transform/core'
import { compactPrimitive, convertPrimitiveToTriangles, getBounds } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'

import { LIGHT_MAX_TRIANGLES } from '@maskshowroom/contracts/constants'

import { ATTRIBUTE_WEIGHTS, LIGHT_ACCEPTED_TRIANGLES, LIGHT_SHAPE_TOLERANCE } from './constants'
import { startSimplifier } from './simplifier'
import type { Simplifier } from './simplifier'
import type { VertexAttribute } from './types'
import { countPrimitiveTriangles, listSceneNodes } from './utils'

const KINDS = ['NORMAL', 'COLOR', 'TEXCOORD'] as const

interface Part {
  primitive: Primitive
  /** Треугольники одного показа. */
  triangles: number
  /** Сколько раз сцена показывает эту часть. */
  copies: number
  /** Допуск в долях габарита самой части. */
  tolerance: number
  /** Единица у вершин на стыке с соседней частью: сдвинься они порознь, открылась бы щель. */
  joints: Uint8Array
}

/**
 * Уменьшает число треугольников сцены до цели, не отходя от формы дальше `LIGHT_SHAPE_TOLERANCE`. Дойти до цели не
 * обещает. Ждёт координат и свойств вершин в числах с плавающей точкой и сшитых одинаковых вершин.
 */
export const simplifyGeometry = async (document: Document): Promise<void> => {
  await MeshoptSimplifier.ready

  // Мелкие части — первыми: что не удалось убрать у них, уберут у крупных
  const parts = listParts(document).sort((a, b) => a.triangles - b.triangles)
  let budget = LIGHT_MAX_TRIANGLES
  let left = parts.reduce((total, { triangles, copies }) => total + triangles * copies, 0)

  const simplifier = await startSimplifier()

  try {
    for (const part of parts) {
      const { primitive, triangles, copies } = part
      await simplifyPart(part, Math.max(1, Math.floor((budget * triangles) / left)), simplifier.run)
      budget = Math.max(0, budget - countPrimitiveTriangles(primitive) * copies)
      left -= triangles * copies
    }
  } finally {
    await simplifier.stop()
  }
}

const listParts = (document: Document): Part[] => {
  const nodes = listSceneNodes(document)
  const { min, max } = getBounds(document.getRoot().listScenes()[0])
  const sceneSize = Math.max(...max.map((value, i) => value - min[i]))

  return document
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => {
      const owners = nodes.filter((node) => node.getMesh() === mesh)
      // Копия для тени уже упрощена
      if (owners.length === 0) return []

      const primitives = listSurfaces(mesh)
      const joints = findJoints(primitives)

      return primitives.map((primitive, i) => ({
        primitive,
        triangles: countPrimitiveTriangles(primitive),
        copies: owners.length,
        tolerance: toleranceOf(primitive, owners, sceneSize),
        joints: joints[i],
      }))
    })
}

/** Части меша из треугольников; полосы и веера становятся обычными треугольниками. */
const listSurfaces = (mesh: Mesh): Primitive[] => {
  const primitives = mesh.listPrimitives().filter((primitive) => countPrimitiveTriangles(primitive) > 0)

  for (const primitive of primitives) {
    if (primitive.getMode() !== Primitive.Mode.TRIANGLES) convertPrimitiveToTriangles(primitive)
  }

  return primitives
}

/** Общий допуск маски в долях этой части: мелкой бусине незачем быть точнее всей личины. */
const toleranceOf = (primitive: Primitive, owners: Node[], sceneSize: number): number => {
  // Размер части со скелетом задают кости, а не узел: её допуск считается от неё самой
  if (owners.some((node) => node.getSkin())) return LIGHT_SHAPE_TOLERANCE

  const scale = Math.max(
    ...owners.flatMap((node) => {
      const m = node.getWorldMatrix()
      return [0, 4, 8].map((column) => Math.hypot(m[column], m[column + 1], m[column + 2]))
    })
  )
  const size = MeshoptSimplifier.getScale(floatsOf(primitive.getAttribute('POSITION')), 3) * scale

  return Math.min(1, (LIGHT_SHAPE_TOLERANCE * sceneSize) / size)
}

/** Находит вершины, которые стоят в одной точке с вершинами другой части того же меша. */
const findJoints = (primitives: Primitive[]): Uint8Array[] => {
  const positions = primitives.map((primitive) => floatsOf(primitive.getAttribute('POSITION')))
  const marks = positions.map(({ length }) => new Uint8Array(length / 3))
  if (primitives.length < 2) return marks

  const all = new Float32Array(positions.reduce((total, { length }) => total + length, 0))
  let offset = 0
  for (const array of positions) {
    all.set(array, offset)
    offset += array.length
  }
  const first = MeshoptSimplifier.generatePositionRemap(all, 3)

  // Чья вершина стоит в точке: номер части, а у общей точки — `SHARED`
  const SHARED = primitives.length
  const owner = new Uint16Array(first.length)
  const forEachVertex = (visit: (part: number, vertex: number, point: number) => void): void => {
    let start = 0
    for (const [part, { length }] of marks.entries()) {
      for (let vertex = 0; vertex < length; vertex++) visit(part, vertex, first[start + vertex])
      start += length
    }
  }
  forEachVertex((part, _vertex, point) => {
    // Ноль — точку ещё не встречали, поэтому номера сдвинуты на единицу
    if (owner[point] === 0) owner[point] = part + 1
    else if (owner[point] !== part + 1) owner[point] = SHARED + 1
  })
  forEachVertex((part, vertex, point) => {
    if (owner[point] === SHARED + 1) marks[part][vertex] = 1
  })

  return marks
}

/** Отправляет часть считать и заменяет её треугольники оставшимися. */
const simplifyPart = async (part: Part, target: number, simplify: Simplifier['run']): Promise<void> => {
  const { primitive, triangles, tolerance, joints } = part
  const indices = primitive.getIndices()
  if (triangles <= target || !indices) return

  const result = await simplify({
    indices: Uint32Array.from(indices.getArray() ?? []),
    position: floatsOf(primitive.getAttribute('POSITION')),
    attributes: listAttributes(primitive),
    joints,
    target,
    accepted: Math.floor((target * LIGHT_ACCEPTED_TRIANGLES) / LIGHT_MAX_TRIANGLES),
    tolerance,
  })
  if (result.indices.length === 0 || result.indices.length === triangles * 3) return

  // Массивы могли быть общими с другой частью, поэтому прежние не меняются
  primitive.setIndices(indices.clone().setArray(result.indices))
  const normal = primitive.getAttribute('NORMAL')
  if (normal && result.normal) primitive.setAttribute('NORMAL', normal.clone().setArray(result.normal))
  compactPrimitive(primitive)
}

/** Копии свойств, по которым видна разница: их забирает поток. */
const listAttributes = (primitive: Primitive): VertexAttribute[] =>
  primitive.listSemantics().flatMap((semantic) => {
    const accessor = primitive.getAttribute(semantic)
    const kind = KINDS.find((name) => semantic.startsWith(name))
    if (!accessor || !kind) return []

    return [
      {
        kind,
        values: Float32Array.from(floatsOf(accessor)),
        size: accessor.getElementSize(),
        weight: kind === 'TEXCOORD' ? weightOfTexcoord(accessor) : ATTRIBUTE_WEIGHTS[kind],
      },
    ]
  })

/** Повторённая плиткой текстура занимает много единиц развёртки: важна доля, а не сами единицы. */
const weightOfTexcoord = (accessor: Accessor): number => {
  const [min, max] = [accessor.getMin([]), accessor.getMax([])]
  return ATTRIBUTE_WEIGHTS.TEXCOORD / Math.max(1, ...max.map((value, i) => value - min[i]))
}

const floatsOf = (accessor: Accessor | null): Float32Array => {
  const array = accessor?.getArray()
  if (!(array instanceof Float32Array)) throw new Error('vertex attribute is not dequantized')
  return array
}
