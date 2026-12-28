import type { Accessor, Document, Material, Node, Primitive } from '@gltf-transform/core'

import { srgbToLinear } from './color'
import { readTexturePixels } from './textures'
import type { ColorSample, Triple } from './types'
import { forEachTriangle } from './utils'

/** Что известно о материале после обхода геометрии. */
interface MaterialArea {
  area: number
  /** Сумма цветов вершин, взвешенная площадью. */
  tint: Triple
}

const WHITE: Triple = [1, 1, 1]
const HISTOGRAM_LEVELS = 32

/**
 * Базовые цвета поверхности с площадью каждого, в линейном RGB. Материал с текстурой представлен всеми точками её
 * уменьшенной копии и средним цветом вершин, материал без текстуры — цветом вершин каждого треугольника.
 */
export const measureSurfaceColors = async (document: Document): Promise<ColorSample[]> => {
  const histogram = new Map<number, ColorSample>()
  const textured = new Map<Material, MaterialArea>()

  for (const node of document.getRoot().listNodes()) {
    for (const primitive of node.getMesh()?.listPrimitives() ?? [])
      measurePrimitive(node, primitive, histogram, textured)
  }

  for (const [material, { area, tint }] of textured) {
    if (area > 0) await measureTexture(material, area, scale(tint, 1 / area), histogram)
  }

  return [...histogram.values()].map(({ color, weight }) => ({ color: scale(color, 1 / weight), weight }))
}

const measurePrimitive = (
  node: Node,
  primitive: Primitive,
  histogram: Map<number, ColorSample>,
  textured: Map<Material, MaterialArea>
): void => {
  const material = primitive.getMaterial()
  const position = primitive.getAttribute('POSITION')
  const colors = primitive.getAttribute('COLOR_0')
  if (!position) return

  const factor = material ? baseColorOf(material) : WHITE
  const total: MaterialArea = { area: 0, tint: [0, 0, 0] }
  const measureArea = createAreaMeter(node, position.getArray() as Float32Array)
  const hasTexture = Boolean(material?.getBaseColorTexture())

  forEachTriangle(primitive, position, (a, b, c) => {
    const area = measureArea(a, b, c)
    if (!(area > 0 && area < Infinity)) return

    const tint = colors ? averageColor(colors, [a, b, c]) : WHITE
    if (!tint) return

    total.area += area
    for (let i = 0; i < 3; i++) total.tint[i] += tint[i] * area
    if (colors && !hasTexture) addColor(histogram, multiply(tint, factor), area)
  })

  if (material && hasTexture) {
    const { area, tint } = textured.get(material) ?? { area: 0, tint: [0, 0, 0] }
    textured.set(material, { area: area + total.area, tint: add(tint, total.tint) })
  } else if (!colors && total.area > 0) {
    addColor(histogram, factor, total.area)
  }
}

/** Средний цвет вершин. Нечисловые пропускает; не осталось ни одного — цвета нет. */
const averageColor = (colors: Accessor, vertices: number[]): Triple | undefined => {
  const element: number[] = []
  let sum: Triple = [0, 0, 0]
  let count = 0

  for (const vertex of vertices) {
    colors.getElement(vertex, element)
    const [r, g, b] = element
    if (![r, g, b].every(Number.isFinite)) continue

    sum = add(sum, clampColor([r, g, b]))
    count += 1
  }

  return count > 0 ? scale(sum, 1 / count) : undefined
}

const measureTexture = async (
  material: Material,
  area: number,
  tint: Triple,
  histogram: Map<number, ColorSample>
): Promise<void> => {
  const texture = material.getBaseColorTexture()
  if (!texture) return

  const pixels = await readTexturePixels(texture, material.getAlphaMode() !== 'OPAQUE')
  const factor = multiply(baseColorOf(material), tint)
  const weight = area / (pixels.length / 4)

  for (let i = 0; i < pixels.length; i += 4) {
    const color: Triple = [
      srgbToLinear(pixels[i] / 255),
      srgbToLinear(pixels[i + 1] / 255),
      srgbToLinear(pixels[i + 2] / 255),
    ]
    // Прозрачные места не видны
    addColor(histogram, multiply(color, factor), (weight * pixels[i + 3]) / 255)
  }
}

/** Площадь треугольника в координатах сцены: масштаб узла меняет вклад меша. */
const createAreaMeter = (node: Node, positions: Float32Array): ((a: number, b: number, c: number) => number) => {
  const m = node.getWorldMatrix()
  const edge = (from: number, to: number): Triple => {
    const x = positions[to * 3] - positions[from * 3]
    const y = positions[to * 3 + 1] - positions[from * 3 + 1]
    const z = positions[to * 3 + 2] - positions[from * 3 + 2]
    return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]
  }

  return (a, b, c) => {
    const [ux, uy, uz] = edge(a, b)
    const [vx, vy, vz] = edge(a, c)
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
  }
}

const baseColorOf = (material: Material): Triple => {
  const [r, g, b] = material.getBaseColorFactor()
  return clampColor([r, g, b])
}

/** Допустимые значения — от 0 до 1, но в файле бывают любые. */
const clampColor = (color: Triple): Triple => color.map((value) => Math.min(1, Math.max(0, value))) as Triple

/**
 * Складывает близкие цвета вместе: треугольников миллионы, а разных цветов нужны тысячи. Хранит сумму, а не сам цвет,
 * поэтому точность среднего не теряется.
 */
const addColor = (histogram: Map<number, ColorSample>, color: Triple, weight: number): void => {
  if (weight <= 0) return

  // Корень близок к кривой sRGB и намного дешевле её
  const key = color.reduce((sum, value) => {
    const level = Math.min(HISTOGRAM_LEVELS - 1, Math.floor(Math.sqrt(Math.max(0, value)) * HISTOGRAM_LEVELS))
    return sum * HISTOGRAM_LEVELS + level
  }, 0)
  const sample = histogram.get(key)

  if (sample) {
    sample.weight += weight
    for (let i = 0; i < 3; i++) sample.color[i] += color[i] * weight
  } else {
    histogram.set(key, { color: scale(color, weight), weight })
  }
}

const scale = ([r, g, b]: Triple, by: number): Triple => [r * by, g * by, b * by]
const add = (a: Triple, b: Triple): Triple => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const multiply = (a: Triple, b: Triple): Triple => [a[0] * b[0], a[1] * b[1], a[2] * b[2]]
