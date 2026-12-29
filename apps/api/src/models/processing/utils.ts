import type { Accessor, Document, Node, Primitive } from '@gltf-transform/core'

import { DomainError } from '#src/domain-error'
import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

/** Файл повреждён. Причина нужна журналу, автору маски её не показываем. */
export const corrupted = (cause?: unknown): DomainError => {
  const error = new DomainError('model_corrupted', 'The model file is damaged. Export it again')
  error.cause = cause
  return error
}

export const unsupported = (message: string): DomainError => new DomainError('model_unsupported', message)

/** Обходит объекты JSON в глубину без рекурсии: вложенность чужого файла не переполнит стек. `extras` пропускает. */
export function* walkObjects(root: unknown): Generator<Record<string, unknown>> {
  const queue: unknown[] = [root]

  while (queue.length > 0) {
    const value = queue.pop()

    if (Array.isArray(value)) {
      for (const item of value) queue.push(item)
    } else if (typeof value === 'object' && value !== null) {
      yield value as Record<string, unknown>
      for (const [key, item] of Object.entries(value)) {
        if (key !== 'extras') queue.push(item)
      }
    }
  }
}

const TRIANGLES = 4
const TRIANGLE_STRIP = 5
const TRIANGLE_FAN = 6

/** Число треугольников по режиму и числу вершин. У точек и линий — ноль. */
export const countTriangles = (mode: number, vertices: number): number => {
  if (mode === TRIANGLES) return Math.floor(vertices / 3)
  if (mode === TRIANGLE_STRIP || mode === TRIANGLE_FAN) return Math.max(0, vertices - 2)
  return 0
}

/**
 * Треугольники, которые видно на сцене: меш, показанный несколькими узлами, считается столько же раз, а копия для тени —
 * ни разу.
 */
export const countSceneTriangles = (document: Document): number =>
  listSceneNodes(document)
    .flatMap((node) => node.getMesh()?.listPrimitives() ?? [])
    .reduce((total, primitive) => total + countPrimitiveTriangles(primitive), 0)

/** Узлы сцены, кроме копии для тени: её на экране не видно. */
export const listSceneNodes = (document: Document): Node[] => {
  const nodes: Node[] = []
  for (const scene of document.getRoot().listScenes()) scene.traverse((node) => nodes.push(node))
  return nodes.filter((node) => node.getName() !== SHADOW_NODE_NAME)
}

export const countPrimitiveTriangles = (primitive: Primitive): number =>
  countTriangles(primitive.getMode(), (primitive.getIndices() ?? primitive.getAttribute('POSITION'))?.getCount() ?? 0)

/** Вызывает `visit` с номерами вершин каждого треугольника. У всех треугольников одна сторона — лицевая. */
export const forEachTriangle = (
  primitive: Primitive,
  position: Accessor,
  visit: (a: number, b: number, c: number) => void
): void => {
  const mode = primitive.getMode()
  const indices = primitive.getIndices()?.getArray()
  const at = (index: number): number => (indices ? indices[index] : index)
  const count = countTriangles(mode, indices ? indices.length : position.getCount())

  for (let i = 0; i < count; i++) {
    if (mode === TRIANGLES) visit(at(i * 3), at(i * 3 + 1), at(i * 3 + 2))
    else if (mode === TRIANGLE_FAN) visit(at(0), at(i + 1), at(i + 2))
    // В полосе каждый второй треугольник обходится наоборот
    else visit(at(i), at(i + 1 + (i % 2)), at(i + 2 - (i % 2)))
  }
}
