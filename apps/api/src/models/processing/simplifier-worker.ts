import { parentPort, workerData } from 'node:worker_threads'

import { MeshoptSimplifier } from 'meshoptimizer'

import type { SimplifiedMesh, SimplifyTask, VertexAttribute } from './types'

// Поток исполняет этот файл как есть, поэтому значения он берёт только из пакетов: общий с сервером модуль сборка
// положила бы в `main.js`, и поток запустил бы второй сервер

/** Отличает поток упрощения от всякого другого, где этот файл просто импортирован. */
export const WORKER_NAME = 'simplifier'

/**
 * Адрес этого файла: по нему запускается поток. Файл подключают динамическим импортом, поэтому сборка кладёт его
 * отдельным чанком, и адрес верен и в `src/`, и в `dist/`.
 */
export const WORKER_URL = import.meta.url

/** Метки вершин `meshopt_SimplifyVertex_*`: не двигать совсем и не сшивать, даже когда остальные края сшиваются. */
const LOCKED = 1
const SEAM = 2

/** Грани, которые расходятся сильнее 30 градусов, — ребро, и его видно. Слабее — гладкая поверхность. */
const CREASE_COSINE = Math.cos(Math.PI / 6)

/** Сколько разных вершин в одной точке сравнивать: у битой сетки их там могут быть миллионы. */
const CLUSTERS_MAX = 32

const simplify = (task: SimplifyTask): SimplifiedMesh => {
  const { position, attributes, target, accepted, tolerance } = task
  const triangles = task.indices.length / 3
  const points = MeshoptSimplifier.generatePositionRemap(position, 3)
  // У гладкой сетки вершин вдвое меньше, чем треугольников, а у гранёной — втрое больше: у каждой грани свои нормали
  const isFaceted = position.length / 3 > triangles
  const vertices = attributes.length === 0 ? points : listDistinct(points, attributes, isFaceted)
  const used = listUsed(task.indices, vertices)

  // Сетка только из нужных вершин: память счёта зависит от их числа, а не от числа треугольников
  const indices = task.indices.map((index) => used.numbers[vertices[index]])
  const weights = attributes.flatMap(({ size, weight }) => Array<number>(size).fill(weight))
  const input = {
    position: pick([{ values: position, size: 3 }], used.vertices),
    values: pick(attributes, used.vertices),
    marks: markVertices(task.joints, points, attributes, used.vertices),
  }
  const run = (flags: 'Permissive'[]): Uint32Array =>
    MeshoptSimplifier.simplifyWithAttributes(
      indices,
      input.position,
      3,
      input.values,
      weights.length,
      weights,
      input.marks,
      target * 3,
      tolerance,
      flags
    )[0]

  let result = run([])
  if (result.length / 3 > accepted) {
    // Держат сетку края свойств: второй проход сшивает их везде, кроме краёв развёртки
    const permissive = run(['Permissive'])
    if (permissive.length < result.length) result = permissive
  }

  return {
    indices: Uint32Array.from(result, (index) => used.vertices[index]),
    normal: isFaceted ? (attributes.find(({ kind }) => kind === 'NORMAL')?.values ?? null) : null,
  }
}

/** Вершина, которая заменяет каждую: у гранёной сетки соседние грани сшиваются, у гладкой вершины остаются свои. */
const listDistinct = (points: Uint32Array, attributes: VertexAttribute[], isFaceted: boolean): Uint32Array =>
  isFaceted ? smoothFacets(points, attributes) : Uint32Array.from(points.keys())

/**
 * Сшивает гранёную сетку: вершины одной точки, у которых всё одинаково, а нормали расходятся слабо, заменяет одной со
 * средней нормалью. Нормали меняет на месте, возвращает замену для каждой вершины.
 */
const smoothFacets = (points: Uint32Array, attributes: VertexAttribute[]): Uint32Array => {
  const normal = attributes.find(({ kind }) => kind === 'NORMAL')?.values
  const others = attributes.filter(({ kind }) => kind !== 'NORMAL')
  const vertices = Uint32Array.from(points.keys())
  if (!normal) return vertices

  const NONE = 0xffffffff
  /** Следующая из разных вершин той же точки. Первая — сама точка. */
  const next = new Uint32Array(points.length).fill(NONE)
  const sums = Float32Array.from(normal)
  const isSame = (a: number, b: number): boolean => {
    const cosine = [0, 1, 2].reduce((sum, i) => sum + normal[a * 3 + i] * normal[b * 3 + i], 0)
    return cosine > CREASE_COSINE && others.every((attribute) => isEqualAt(attribute, a, b))
  }

  for (let vertex = 0; vertex < points.length; vertex++) {
    let candidate = points[vertex]
    if (candidate === vertex) continue

    for (let i = 0; i < CLUSTERS_MAX; i++) {
      if (isSame(candidate, vertex)) {
        vertices[vertex] = candidate
        for (let axis = 0; axis < 3; axis++) sums[candidate * 3 + axis] += normal[vertex * 3 + axis]
        break
      }
      if (next[candidate] === NONE) {
        next[candidate] = vertex
        break
      }
      candidate = next[candidate]
    }
  }

  for (let i = 0; i < sums.length; i += 3) {
    const length = Math.hypot(sums[i], sums[i + 1], sums[i + 2])
    if (length > 0) for (let axis = 0; axis < 3; axis++) normal[i + axis] = sums[i + axis] / length
  }

  return vertices
}

/** Вершины, на которые ссылаются треугольники, и новый номер каждой из них. */
const listUsed = (indices: Uint32Array, vertices: Uint32Array) => {
  const numbers = new Uint32Array(vertices.length)
  for (const index of indices) numbers[vertices[index]] = 1

  let count = 0
  const used = new Uint32Array(numbers.reduce((total, value) => total + value, 0))
  for (let vertex = 0; vertex < numbers.length; vertex++) {
    if (numbers[vertex] === 0) continue
    used[count] = vertex
    numbers[vertex] = count
    count += 1
  }

  return { vertices: used, numbers }
}

/** Свойства выбранных вершин подряд, одной строкой на вершину. */
const pick = (columns: { values: Float32Array; size: number }[], vertices: Uint32Array): Float32Array => {
  const stride = columns.reduce((total, { size }) => total + size, 0)
  const result = new Float32Array(vertices.length * stride)
  let start = 0

  for (const { values, size } of columns) {
    for (let i = 0; i < vertices.length; i++) {
      for (let j = 0; j < size; j++) result[i * stride + start + j] = values[vertices[i] * size + j]
    }
    start += size
  }

  return result
}

/** Метки выбранных вершин. Край развёртки — там, где в одной точке сходятся разные её координаты. */
const markVertices = (
  joints: Uint8Array,
  points: Uint32Array,
  attributes: VertexAttribute[],
  vertices: Uint32Array
): Uint8Array => {
  const maps = attributes.filter(({ kind }) => kind === 'TEXCOORD')
  const isSeam = new Uint8Array(points.length)
  for (let vertex = 0; vertex < points.length; vertex++) {
    if (!maps.every((map) => isEqualAt(map, vertex, points[vertex]))) isSeam[points[vertex]] = 1
  }

  return Uint8Array.from(vertices, (vertex) => joints[vertex] * LOCKED + isSeam[points[vertex]] * SEAM)
}

const isEqualAt = ({ values, size }: VertexAttribute, a: number, b: number): boolean => {
  for (let i = 0; i < size; i++) if (values[a * size + i] !== values[b * size + i]) return false
  return true
}

if (parentPort && workerData === WORKER_NAME) {
  const port = parentPort
  await MeshoptSimplifier.ready

  port.on('message', (task: SimplifyTask) => port.postMessage(simplify(task)))
}
