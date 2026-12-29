import type { GLTF } from '@gltf-transform/core'

import { GlbBuilder } from './glb'

export interface MaskPart {
  /** Клеток на сторону: треугольников вдвое больше их квадрата. */
  cells?: number
  size?: number
  /** Сдвиг по X, чтобы части не совпадали. */
  offset?: number
  /** Готовая форма вместо пластины. */
  surface?: Surface
  material?: GLTF.IMaterial
  /** Цвет вершины по её номеру, линейный. */
  vertexColor?: (index: number) => readonly [number, number, number]
}

export interface Surface {
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  indices: Uint32Array
}

/** Выпуклая пластина: грубое подобие маски, у которой все вершины разные. */
export const createSurface = (cells: number, size = 1, offset = 0): Surface => {
  const side = cells + 1
  const position = new Float32Array(side * side * 3)
  const normal = new Float32Array(side * side * 3)
  const uv = new Float32Array(side * side * 2)
  const indices = new Uint32Array(cells * cells * 6)

  for (let i = 0; i < side * side; i++) {
    const u = (i % side) / cells
    const v = Math.floor(i / side) / cells
    const x = u - 0.5
    const y = v - 0.5
    const length = Math.hypot(x, y, 1)

    position.set([x * size + offset, y * size, (0.5 - x * x - y * y) * size], i * 3)
    normal.set([x / length, y / length, 1 / length], i * 3)
    uv.set([u, 1 - v], i * 2)
  }
  for (let i = 0; i < cells * cells; i++) {
    const a = Math.floor(i / cells) * side + (i % cells)
    indices.set([a, a + 1, a + side, a + 1, a + side + 1, a + side], i * 6)
  }

  return { position, normal, uv, indices }
}

/** Колючая пластина: и высота, и нормаль каждой вершины случайны на вид, поэтому лишних треугольников у неё нет. */
export const createNoise = (cells: number): Surface => {
  const surface = createSurface(cells)
  const noiseAt = (i: number): number => Math.sin(43758 * Math.sin(13 * i))

  for (let i = 0; i < surface.position.length; i += 3) {
    const normal = [noiseAt(i), noiseAt(i + 1), 1]
    surface.position[i + 2] += 0.02 * noiseAt(i + 2)
    surface.normal.set(
      normal.map((value) => value / Math.hypot(...normal)),
      i
    )
  }
  return surface
}

/** Добавляет в сцену часть маски: свой меш, узел и материал. */
export const addPart = (builder: GlbBuilder, part: MaskPart = {}): void => {
  const { cells = 4, size, offset, material = {}, vertexColor } = part
  const surface = part.surface ?? createSurface(cells, size, offset)
  const { json } = builder
  const vertices = surface.position.length / 3

  json.materials.push(material)
  json.meshes.push({
    primitives: [
      {
        attributes: {
          POSITION: builder.addAccessor(surface.position, 'VEC3'),
          NORMAL: builder.addAccessor(surface.normal, 'VEC3'),
          TEXCOORD_0: builder.addAccessor(surface.uv, 'VEC2'),
          ...(vertexColor && {
            COLOR_0: builder.addAccessor(
              Float32Array.from(Array.from({ length: vertices }, (_, i) => vertexColor(i)).flat()),
              'VEC3'
            ),
          }),
        },
        indices: builder.addAccessor(surface.indices, 'SCALAR'),
        material: json.materials.length - 1,
      },
    ],
  })
  json.nodes.push({ mesh: json.meshes.length - 1 })
  json.scenes[0].nodes.push(json.nodes.length - 1)
}

export const createMask = (...parts: MaskPart[]): GlbBuilder => {
  const builder = new GlbBuilder()
  for (const part of parts.length > 0 ? parts : [{}]) addPart(builder, part)
  return builder
}

/** Материал с одной текстурой цвета. */
export const texturedMaterial = (texture: number): GLTF.IMaterial => ({
  pbrMetallicRoughness: { baseColorTexture: { index: texture } },
})
