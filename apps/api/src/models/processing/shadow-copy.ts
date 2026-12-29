import type { Document, mat4, Node, Primitive } from '@gltf-transform/core'
import { Logger } from '@nestjs/common'

import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

import {
  SHADOW_ACCEPTED_TRIANGLES,
  SHADOW_MIN_TRIANGLES,
  SHADOW_SHAPE_TOLERANCE,
  SHADOW_SOURCE_MAX_TRIANGLES,
  SHADOW_TARGET_TRIANGLES,
} from './constants'
import { startSimplifier } from './simplifier'
import type { BareShape, Triple } from './types'
import { countPrimitiveTriangles, countSceneTriangles, forEachTriangle, listSceneNodes } from './utils'

const logger = new Logger('ShadowCopy')

interface Part {
  node: Node
  primitive: Primitive
}

/**
 * Кладёт в сцену лёгкую копию маски, которая только бросает тень: одна сетка из всех частей, без материала, нормалей и
 * развёртки. Не нужна или не вышла — сцена остаётся прежней: тень тогда бросает сама маска, просто дороже.
 */
export const addShadowCopy = async (document: Document): Promise<void> => {
  const triangles = countSceneTriangles(document)
  if (triangles < SHADOW_MIN_TRIANGLES || triangles > SHADOW_SOURCE_MAX_TRIANGLES) return

  const parts = listParts(document)
  // Вырез прозрачной маски — в текстуре, а копия её не видит: закрытое текстурой место бросило бы тень
  if (parts.some(({ primitive }) => (primitive.getMaterial()?.getAlphaMode() ?? 'OPAQUE') !== 'OPAQUE')) return

  try {
    const copy = await simplifyShape(mergeParts(parts))
    const count = copy.indices.length / 3
    if (count > 0 && count <= Math.min(SHADOW_ACCEPTED_TRIANGLES, triangles / 2)) addNode(document, copy)
  } catch (error) {
    logger.warn(`The model is saved without a shadow copy: ${error instanceof Error ? error.message : 'unknown error'}`)
  }
}

const listParts = (document: Document): Part[] =>
  listSceneNodes(document).flatMap((node) =>
    (node.getMesh()?.listPrimitives() ?? [])
      .filter((primitive) => countPrimitiveTriangles(primitive) > 0)
      .map((primitive) => ({ node, primitive }))
  )

const addNode = (document: Document, { position, indices }: BareShape): void => {
  const [buffer] = document.getRoot().listBuffers()
  const accessor = (type: 'VEC3' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) =>
    document.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  const primitive = document
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', position))
    .setIndices(accessor('SCALAR', indices))
  const node = document.createNode(SHADOW_NODE_NAME).setMesh(document.createMesh().addPrimitive(primitive))

  document.getRoot().listScenes()[0].addChild(node)
}

const simplifyShape = async (shape: BareShape): Promise<BareShape> => {
  const simplifier = await startSimplifier()

  try {
    const { indices } = await simplifier.run({
      ...shape,
      attributes: [],
      joints: new Uint8Array(shape.position.length / 3),
      target: SHADOW_TARGET_TRIANGLES,
      accepted: SHADOW_TARGET_TRIANGLES,
      tolerance: SHADOW_SHAPE_TOLERANCE,
    })
    return compact(shape.position, indices)
  } finally {
    await simplifier.stop()
  }
}

/** Оставляет только вершины, на которые ссылаются треугольники. */
const compact = (position: Float32Array, indices: Uint32Array): BareShape => {
  const numbers = new Map<number, number>()
  const renumbered = Uint32Array.from(indices, (vertex) => {
    const number = numbers.get(vertex) ?? numbers.size
    numbers.set(vertex, number)
    return number
  })
  const used = new Float32Array(numbers.size * 3)
  for (const [vertex, number] of numbers) used.set(position.subarray(vertex * 3, vertex * 3 + 3), number * 3)

  return { position: used, indices: renumbered }
}

// ------------------------------------------------------------------------------------------------ сведение частей

/** Сводит части в одну сетку в координатах сцены: каждую — там и в той позе, где её видно. */
const mergeParts = (parts: Part[]): BareShape => {
  const vertices = parts.reduce((total, { primitive }) => total + countVertices(primitive), 0)
  const triangles = parts.reduce((total, { primitive }) => total + countPrimitiveTriangles(primitive), 0)
  const position = new Float32Array(vertices * 3)
  const indices = new Uint32Array(triangles * 3)
  let start = 0
  let end = 0

  for (const { node, primitive } of parts) {
    const source = primitive.getAttribute('POSITION')
    if (!source) continue

    const place = createPlacer(node, primitive)
    const point: Triple = [0, 0, 0]
    for (let vertex = 0; vertex < source.getCount(); vertex++) {
      source.getElement(vertex, point)
      position.set(place(vertex, point), (start + vertex) * 3)
    }

    // Отражённая часть вывернута наизнанку и без разворота не сошлась бы с соседней
    const isMirrored = !node.getSkin() && determinantOf(node.getWorldMatrix()) < 0
    forEachTriangle(primitive, source, (a, b, c) => {
      indices.set(isMirrored ? [start + a, start + c, start + b] : [start + a, start + b, start + c], end)
      end += 3
    })
    start += source.getCount()
  }
  if (!position.every(Number.isFinite)) throw new Error('the pose has wrong numbers')

  return { position, indices }
}

const countVertices = (primitive: Primitive): number => primitive.getAttribute('POSITION')?.getCount() ?? 0

type Placer = (vertex: number, point: Triple) => Triple

/** Ставит вершину туда, где её рисует three.js: по матрице узла, а со скелетом — по костям, без учёта узла. */
const createPlacer = (node: Node, primitive: Primitive): Placer => {
  const skin = node.getSkin()
  const [joints, weights] = [primitive.getAttribute('JOINTS_0'), primitive.getAttribute('WEIGHTS_0')]
  if (!skin || !joints || !weights) {
    const matrix = node.getWorldMatrix()
    return (_vertex, point) => transform(matrix, point)
  }

  const binds = skin.getInverseBindMatrices()
  const bones = skin
    .listJoints()
    .map((joint, i) => multiply(joint.getWorldMatrix(), binds?.getElement<mat4>(i, [] as unknown as mat4)))
  const [joint, weight]: [number[], number[]] = [[], []]

  return (vertex, point) => {
    joints.getElement(vertex, joint)
    weights.getElement(vertex, weight)
    const total = weight.reduce((sum, value) => sum + Math.abs(value), 0)
    // Без весов three.js держит вершину за первую кость
    const shares = total === 0 ? [1, 0, 0, 0] : weight.map((value) => value / total)
    const placed: Triple = [0, 0, 0]

    for (const [i, share] of shares.entries()) {
      if (share === 0) continue
      const bone = bones.at(joint[i])
      if (!bone) throw new Error('the armature has no such bone')
      const moved = transform(bone, point)
      for (let axis = 0; axis < 3; axis++) placed[axis] += moved[axis] * share
    }
    return placed
  }
}

const transform = (m: mat4, [x, y, z]: Triple): Triple => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
]

/** Произведение матриц узлов: нижняя строка у обеих — `0 0 0 1`. */
const multiply = (a: mat4, b: mat4 | undefined): mat4 => {
  if (!b) throw new Error('the armature has no bind matrices')
  const columns = [0, 4, 8].flatMap((i) => [...rotate(a, [b[i], b[i + 1], b[i + 2]]), 0])
  return [...columns, ...transform(a, [b[12], b[13], b[14]]), 1] as mat4
}

const rotate = (m: mat4, [x, y, z]: Triple): Triple => [
  m[0] * x + m[4] * y + m[8] * z,
  m[1] * x + m[5] * y + m[9] * z,
  m[2] * x + m[6] * y + m[10] * z,
]

const determinantOf = (m: mat4): number =>
  m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5])
