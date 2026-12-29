import { BoxGeometry } from 'three'
import type { BufferGeometry } from 'three'

import { encodeAttributes } from './meshopt'

export type Image = { mimeType: 'image/png' | 'image/webp'; data: Uint8Array }

export type MaskOptions = {
  /** Габариты в единицах модели и её середина. */
  size?: readonly [number, number, number]
  center?: readonly [number, number, number]
  segments?: number
  /** Форма вместо коробки: растягивается до габаритов `size`. */
  shape?: BufferGeometry
  /** Цвет материала без текстуры, линейные доли. */
  baseColor?: readonly [number, number, number]
  roughness?: number
  color?: Image
  normal?: Image
  /** Цвет без освещения: на экране он совпадает с цветом текстуры. */
  unlit?: boolean
  /** Вид файлов сервера: сжатые вершины и целые координаты. */
  compressed?: boolean
}

const FLOAT = 5126
const SHORT = 5122
const BYTE = 5120
const UNSIGNED_SHORT = 5123

/** Маска в формате GLB, по умолчанию коробка. */
export const createGlb = ({
  size = [0.2, 0.2, 0.1],
  center = [0, 0, 0],
  segments = 2,
  shape = new BoxGeometry(2, 2, 2, segments, segments, segments),
  baseColor = [1, 1, 1],
  roughness = 1,
  color,
  normal,
  unlit = false,
  compressed = false,
}: MaskOptions = {}): Buffer<ArrayBuffer> => {
  const { position, normal: normals, uv } = shape.attributes
  const { count } = position
  const indices = Uint16Array.from(shape.index!.array)

  const parts: Uint8Array[] = []
  let length = 0
  const bufferViews: object[] = []
  const accessors: object[] = []

  const append = (data: Uint8Array) => {
    const byteOffset = length
    const padded = new Uint8Array(Math.ceil(data.byteLength / 4) * 4)
    padded.set(data)
    parts.push(padded)
    length += padded.byteLength
    return { buffer: 0, byteOffset, byteLength: data.byteLength }
  }

  const addAttribute = (values: ArrayLike<number>, itemSize: number, componentType: number, bounds?: object) => {
    const type = itemSize === 3 ? 'VEC3' : 'VEC2'
    const packed = compressed ? quantize(values, itemSize, componentType) : null
    const data = packed?.data ?? new Uint8Array(Float32Array.from(values).buffer)

    if (packed) {
      const { stride } = packed
      bufferViews.push({
        // Второй буфер по спецификации — место под распакованное, байтов в файле у него нет
        buffer: 1,
        byteLength: data.byteLength,
        byteStride: stride,
        extensions: {
          EXT_meshopt_compression: {
            ...append(encodeAttributes(data, stride)),
            byteStride: stride,
            count,
            mode: 'ATTRIBUTES',
          },
        },
      })
    } else {
      bufferViews.push(append(data))
    }
    accessors.push({
      bufferView: bufferViews.length - 1,
      componentType: packed ? componentType : FLOAT,
      normalized: packed !== null,
      count,
      type,
      ...bounds,
    })
    return accessors.length - 1
  }

  const attributes = {
    POSITION: addAttribute(position.array, 3, SHORT, { min: [-1, -1, -1], max: [1, 1, 1] }),
    NORMAL: addAttribute(normals.array, 3, BYTE),
    TEXCOORD_0: addAttribute(uv.array, 2, UNSIGNED_SHORT),
  }
  bufferViews.push(append(new Uint8Array(indices.buffer)))
  accessors.push({
    bufferView: bufferViews.length - 1,
    componentType: UNSIGNED_SHORT,
    count: indices.length,
    type: 'SCALAR',
  })

  const images: object[] = []
  const textures: object[] = []
  const addTexture = ({ mimeType, data }: Image) => {
    bufferViews.push(append(data))
    images.push({ mimeType, bufferView: bufferViews.length - 1 })
    const source = images.length - 1
    textures.push(mimeType === 'image/webp' ? { extensions: { EXT_texture_webp: { source } } } : { source })
    return { index: textures.length - 1 }
  }

  const material = {
    pbrMetallicRoughness: {
      metallicFactor: 0,
      baseColorFactor: [...baseColor, 1],
      roughnessFactor: roughness,
      ...(color && { baseColorTexture: addTexture(color) }),
    },
    ...(normal && { normalTexture: addTexture(normal) }),
    ...(unlit && { extensions: { KHR_materials_unlit: {} } }),
  }

  const required = compressed ? ['EXT_meshopt_compression', 'KHR_mesh_quantization'] : []
  const optional = [
    ...(unlit ? ['KHR_materials_unlit'] : []),
    ...([color, normal].some((image) => image?.mimeType === 'image/webp') ? ['EXT_texture_webp'] : []),
  ]

  return packGlb(
    {
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, translation: center, scale: size.map((value) => value / 2) }],
      meshes: [{ primitives: [{ attributes, indices: accessors.length - 1, material: 0 }] }],
      materials: [material],
      accessors,
      bufferViews,
      buffers: [
        { byteLength: length },
        ...(compressed ? [{ byteLength: length, extensions: { EXT_meshopt_compression: { fallback: true } } }] : []),
      ],
      ...(textures.length > 0 && { textures, images }),
      ...(required.length + optional.length > 0 && { extensionsUsed: [...required, ...optional] }),
      ...(required.length > 0 && { extensionsRequired: required }),
    },
    Buffer.concat(parts)
  )
}

/** Целые координаты. Шаг между вершинами кратен четырём байтам: этого требует glTF. */
const quantize = (values: ArrayLike<number>, itemSize: number, componentType: number) => {
  const [Type, limit] =
    componentType === SHORT
      ? ([Int16Array, 32767] as const)
      : componentType === BYTE
        ? ([Int8Array, 127] as const)
        : ([Uint16Array, 65535] as const)
  const stride = Math.ceil((itemSize * Type.BYTES_PER_ELEMENT) / 4) * 4
  const step = stride / Type.BYTES_PER_ELEMENT
  const packed = new Type((values.length / itemSize) * step)
  for (let i = 0; i < values.length; i++) {
    packed[Math.floor(i / itemSize) * step + (i % itemSize)] = Math.round(values[i] * limit)
  }
  return { data: new Uint8Array(packed.buffer), stride }
}

const packGlb = (json: object, bin: Uint8Array): Buffer<ArrayBuffer> => {
  const text = Buffer.from(JSON.stringify(json))
  const jsonLength = Math.ceil(text.length / 4) * 4
  const glb = Buffer.alloc(28 + jsonLength + bin.length)

  glb.write('glTF', 0, 'latin1')
  glb.writeUInt32LE(2, 4)
  glb.writeUInt32LE(glb.length, 8)
  glb.writeUInt32LE(jsonLength, 12)
  glb.write('JSON', 16, 'latin1')
  glb.fill(' ', 20, 20 + jsonLength).set(text, 20)
  glb.writeUInt32LE(bin.length, 20 + jsonLength)
  glb.write('BIN\0', 24 + jsonLength, 'latin1')
  glb.set(bin, 28 + jsonLength)
  return glb
}
