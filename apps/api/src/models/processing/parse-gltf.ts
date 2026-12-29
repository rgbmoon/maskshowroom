import { GLB_BUFFER } from '@gltf-transform/core'

import { DomainError } from '#src/domain-error'

import {
  DISCARDED_EXTENSIONS,
  GEOMETRY_MAX_BYTES,
  IMAGES_MAX,
  JOINTS_MAX,
  MATERIALS_MAX,
  NODE_DEPTH_MAX,
  NODES_MAX,
  PRIMITIVES_MAX,
  REJECTED_EXTENSIONS,
  SKINS_MAX,
  SUPPORTED_EXTENSIONS,
  TRIANGLES_MAX,
} from './constants'
import { gltfSchema } from './gltf-schema'
import type { Gltf } from './gltf-schema'
import { withoutZeroScale } from './node-transform'
import type { CheckOptions, GlbContent, ParsedModel } from './types'
import { corrupted, countTriangles, unsupported, walkObjects } from './utils'

type Accessor = Gltf['accessors'][number]
type Primitive = Gltf['meshes'][number]['primitives'][number]

const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 } as const
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 } as const
const UNSIGNED: readonly number[] = [5121, 5123, 5125]

const ATTRIBUTE_TYPES: Record<string, readonly Accessor['type'][]> = {
  POSITION: ['VEC3'],
  NORMAL: ['VEC3'],
  TANGENT: ['VEC4'],
  TEXCOORD: ['VEC2'],
  COLOR: ['VEC3', 'VEC4'],
  JOINTS: ['VEC4'],
  WEIGHTS: ['VEC4'],
}

/**
 * Проверяет JSON модели и собирает из него новый, только с нужными полями. Библиотека получает уже безопасный документ:
 * все ссылки внутри массивов, размеры посчитаны, данные буферов и картинок лежат рядом.
 */
export const parseGltf = ({ json, bin }: GlbContent, { limits }: CheckOptions = { limits: true }): ParsedModel => {
  assertNoExternalReferences(json)

  const source = gltfSchema.parse(json)
  const gltf = limits ? withoutShadowCopy(source) : source
  assertExtensions(gltf)
  if (limits) assertCounts(gltf)

  const buffers = readBuffers(gltf, bin)
  const viewSizes = checkBufferViews(gltf, buffers)
  const accessorSizes = checkAccessors(gltf, viewSizes)
  const primitivesSize = checkMeshes(gltf, accessorSizes)
  checkMaterials(gltf)
  checkSkins(gltf)
  const { roots, depth, triangles } = checkNodes(gltf)

  if (limits) {
    const geometrySize = Math.max(sum(viewSizes), sum(accessorSizes), primitivesSize)
    assertSizes({ geometrySize, depth, triangles })
  }

  const images = readImages(gltf, buffers)
  const extensionsUsed = listExtensions([gltf.bufferViews, gltf.materials])

  const checked = {
    ...gltf,
    asset: { version: '2.0' },
    extensionsUsed,
    // Остальные расширения браузер вправе не понять, а без распаковки геометрии нет
    extensionsRequired: extensionsUsed.filter((name) => name === 'EXT_meshopt_compression'),
    // Имена с `__` библиотека считает внутренними и в документ не переносит
    buffers: gltf.buffers.map((buffer, i) => ({ ...buffer, uri: buffer.uri && `__buffer-${i}` })),
    accessors: gltf.accessors.map(withSparseOffsets),
    images: images.map(({ mimeType }, i) => ({ uri: `__image-${i}`, mimeType })),
    textures: gltf.textures.map((texture) => ({ sampler: texture.sampler, source: sourceOf(texture) })),
    // Морф-формы без действующего веса на форму не влияют, остальные отклонил `assertNoMorphs`
    meshes: gltf.meshes.map(({ primitives }) => ({
      primitives: primitives.map((primitive) => ({ ...primitive, targets: undefined })),
    })),
    nodes: gltf.nodes.map((node) => ({ ...withoutZeroScale(node), weights: undefined })),
    scenes: [{ nodes: roots }],
    scene: 0,
  }

  return {
    json: checked,
    resources: Object.fromEntries([
      ...buffers.flatMap((data, i) => (data ? [[gltf.buffers[i].uri ? `__buffer-${i}` : GLB_BUFFER, data]] : [])),
      ...images.map(({ data }, i) => [`__image-${i}`, data]),
    ]) as ParsedModel['resources'],
  }
}

/**
 * Копию для тени сервер делает сам. В загруженном файле она бывает, если это готовая модель сайта: без имени копия стала
 * бы видимой частью маски. У остальных узлов с таким именем пропадает только имя.
 */
const withoutShadowCopy = (gltf: Gltf): Gltf => ({
  ...gltf,
  nodes: gltf.nodes.map(({ name, ...node }) =>
    name !== undefined && node.mesh !== undefined && isBareShape(gltf.meshes[node.mesh])
      ? { ...node, mesh: undefined }
      : node
  ),
})

const isBareShape = (mesh: Gltf['meshes'][number] | undefined): boolean =>
  mesh !== undefined &&
  mesh.primitives.every(
    ({ material, attributes }) => material === undefined && Object.keys(attributes).join() === 'POSITION'
  )

/** Элемент по ссылке из файла. Ссылка мимо массива — битый файл. */
const at = <T>(items: readonly T[], index: number): T => {
  if (index >= items.length) throw corrupted('index is out of range')
  return items[index]
}

// ----------------------------------------------------------------------------------------------- ссылки и расширения

/** Смотрит на все поля вида `uri`, в том числе внутри расширений, которые потом отбрасываются. */
const assertNoExternalReferences = (json: unknown): void => {
  for (const object of walkObjects(json)) {
    for (const [key, value] of Object.entries(object)) {
      if (/uri$/i.test(key) && typeof value === 'string' && !/^data:/i.test(value)) {
        throw new DomainError(
          'model_external_reference',
          'The model refers to external files. Export it as a single GLB with everything embedded'
        )
      }
    }
  }
}

const assertExtensions = ({ extensionsUsed, extensionsRequired }: Gltf): void => {
  for (const name of [...extensionsUsed, ...extensionsRequired]) {
    const reason = REJECTED_EXTENSIONS.get(name)
    if (reason) throw unsupported(reason)
  }

  for (const name of extensionsRequired) {
    if (SUPPORTED_EXTENSIONS.has(name) || DISCARDED_EXTENSIONS.has(name)) continue

    // Название пришло из файла: в текст ошибки оно попадает, только если похоже на название расширения
    const label = /^[A-Z]{2,8}_\w{1,60}$/.test(name) ? ` ${name}` : ''
    throw unsupported(`The model requires an unsupported extension${label}. Export it again without it`)
  }
}

const listExtensions = (parts: unknown): string[] => {
  const names = new Set<string>()

  for (const { extensions } of walkObjects(parts)) {
    for (const name of Object.keys(extensions ?? {})) names.add(name)
  }

  return [...names].sort()
}

const assertCounts = (gltf: Gltf): void => {
  const primitives = sum(gltf.meshes.map((mesh) => mesh.primitives.length))
  const joints = sum(gltf.skins.map((skin) => skin.joints.length))

  if (gltf.nodes.length > NODES_MAX) throw unsupported(`The model has too many objects. The limit is ${NODES_MAX}`)
  if (primitives > PRIMITIVES_MAX) throw unsupported(`The model has too many parts. The limit is ${PRIMITIVES_MAX}`)
  if (gltf.materials.length > MATERIALS_MAX) {
    throw unsupported(`The model has too many materials. The limit is ${MATERIALS_MAX}`)
  }
  if (gltf.images.length > IMAGES_MAX) throw unsupported(`The model has too many textures. The limit is ${IMAGES_MAX}`)
  if (gltf.skins.length > SKINS_MAX) throw unsupported(`The model has too many armatures. The limit is ${SKINS_MAX}`)
  if (joints > JOINTS_MAX) throw unsupported(`The model has too many bones. The limit is ${JOINTS_MAX}`)
}

const assertSizes = (size: { geometrySize: number; depth: number; triangles: number }): void => {
  if (size.geometrySize > GEOMETRY_MAX_BYTES) {
    throw unsupported('The model has too much geometry. Reduce the number of triangles')
  }
  if (size.depth > NODE_DEPTH_MAX) {
    throw unsupported(`The objects are nested too deep. The limit is ${NODE_DEPTH_MAX} levels`)
  }
  if (size.triangles > TRIANGLES_MAX) {
    throw unsupported(`The model has too many triangles. The limit is ${TRIANGLES_MAX}`)
  }
}

// ---------------------------------------------------------------------------------------------------- двоичные данные

type Buffers = (Uint8Array | undefined)[]

/** Данные буферов. У запасного буфера EXT_meshopt_compression данных нет: его заменяет сжатый. */
const readBuffers = (gltf: Gltf, bin: Uint8Array | undefined): Buffers =>
  gltf.buffers.map(({ uri, byteLength, extensions }, i) => {
    const data = uri === undefined ? (i === 0 ? bin : undefined) : decodeDataUri(uri)

    if (!data) {
      if (extensions?.EXT_meshopt_compression?.fallback) return undefined
      throw corrupted('buffer has no data')
    }
    if (byteLength > data.byteLength) throw corrupted('buffer is cut')

    return data.subarray(0, byteLength)
  })

const decodeDataUri = (uri: string): Uint8Array => {
  const comma = uri.indexOf(',')
  if (comma < 0 || !/;base64$/i.test(uri.slice(0, comma))) throw corrupted('data URI is not base64')
  return Buffer.from(uri.slice(comma + 1), 'base64')
}

const sliceBuffer = (buffers: Buffers, index: number, offset: number, length: number): Uint8Array => {
  const data = at(buffers, index)
  if (!data || offset + length > data.byteLength) throw corrupted('buffer view is out of range')
  return data.subarray(offset, offset + length)
}

/** Возвращает распакованный размер каждого представления. */
const checkBufferViews = (gltf: Gltf, buffers: Buffers): number[] =>
  gltf.bufferViews.map(({ buffer, byteOffset = 0, byteLength, extensions }) => {
    const packed = extensions?.EXT_meshopt_compression

    if (!packed) {
      sliceBuffer(buffers, buffer, byteOffset, byteLength)
      return byteLength
    }

    at(gltf.buffers, buffer)
    sliceBuffer(buffers, packed.buffer, packed.byteOffset ?? 0, packed.byteLength)
    return packed.count * packed.byteStride
  })

const readImages = (gltf: Gltf, buffers: Buffers): { data: Uint8Array; mimeType: string }[] =>
  gltf.images.map(({ uri, bufferView }) => {
    let data: Uint8Array

    if (uri !== undefined) {
      data = decodeDataUri(uri)
    } else if (bufferView !== undefined) {
      const { buffer, byteOffset = 0, byteLength } = at(gltf.bufferViews, bufferView)
      data = sliceBuffer(buffers, buffer, byteOffset, byteLength)
    } else {
      throw corrupted('image has no data')
    }

    return { data, mimeType: detectImageType(data) }
  })

/** Формат по содержимому: типу из файла не верим, иначе декодеру можно подсунуть SVG или PDF. */
const detectImageType = (data: Uint8Array): string => {
  const head = Buffer.from(data.subarray(0, 12)).toString('latin1')

  if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (head.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (/^RIFF.{4}WEBP$/s.test(head)) return 'image/webp'
  if (/^.{4}ftypavi[fs]$/s.test(head)) return 'image/avif'

  throw unsupported('The model has a texture in an unsupported format. Use PNG, JPEG or WebP')
}

// ---------------------------------------------------------------------------------------------------------- геометрия

/** Возвращает распакованный размер каждого массива. */
const checkAccessors = (gltf: Gltf, viewSizes: number[]): number[] => {
  const assertFits = (index: number, offset: number, count: number, elementBytes: number): void => {
    const stride = at(gltf.bufferViews, index).byteStride ?? elementBytes
    if (stride < elementBytes || offset + stride * (count - 1) + elementBytes > viewSizes[index]) {
      throw corrupted('accessor is out of range')
    }
  }

  return gltf.accessors.map(({ bufferView, byteOffset = 0, componentType, count, type, sparse }) => {
    const elementBytes = TYPE_SIZE[type] * COMPONENT_BYTES[componentType]

    if (bufferView !== undefined) assertFits(bufferView, byteOffset, count, elementBytes)
    if (sparse) {
      if (sparse.count > count) throw corrupted('sparse accessor is out of range')
      const { indices, values } = sparse
      assertFits(indices.bufferView, indices.byteOffset ?? 0, sparse.count, COMPONENT_BYTES[indices.componentType])
      assertFits(values.bufferView, values.byteOffset ?? 0, sparse.count, elementBytes)
    }

    return count * elementBytes
  })
}

/** Без явного смещения библиотека берёт для разреженных данных смещение самого массива. */
const withSparseOffsets = (accessor: Accessor): Accessor => {
  const { sparse } = accessor
  if (!sparse) return accessor

  return {
    ...accessor,
    sparse: {
      ...sparse,
      indices: { ...sparse.indices, byteOffset: sparse.indices.byteOffset ?? 0 },
      values: { ...sparse.values, byteOffset: sparse.values.byteOffset ?? 0 },
    },
  }
}

/** Возвращает размер данных всех примитивов. Общий массив входит в него столько раз, сколько на него ссылаются. */
const checkMeshes = (gltf: Gltf, accessorSizes: number[]): number => {
  let bytes = 0

  for (const primitive of gltf.meshes.flatMap((mesh) => mesh.primitives)) {
    const position = primitive.attributes.POSITION
    if (position === undefined) throw corrupted('primitive has no positions')
    const { count } = at(gltf.accessors, position)

    for (const [name, index] of Object.entries(primitive.attributes)) checkAttribute(gltf, name, index, count)

    if (primitive.indices !== undefined) {
      const { type, componentType } = at(gltf.accessors, primitive.indices)
      if (type !== 'SCALAR' || !UNSIGNED.includes(componentType)) throw corrupted('indices have a wrong type')
    }
    if (primitive.material !== undefined) at(gltf.materials, primitive.material)

    bytes += sum(listAccessors(primitive).map((index) => accessorSizes[index]))
  }

  return bytes
}

const checkAttribute = (gltf: Gltf, name: string, index: number, count: number): void => {
  const accessor = at(gltf.accessors, index)

  if (
    accessor.count !== count ||
    accessor.componentType === 5125 ||
    !ATTRIBUTE_TYPES[name.replace(/_\d$/, '')].includes(accessor.type)
  ) {
    throw corrupted(`wrong attribute ${name}`)
  }
}

const listAccessors = ({ attributes, indices }: Primitive): number[] => [
  ...Object.values(attributes),
  ...(indices === undefined ? [] : [indices]),
]

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

// ------------------------------------------------------------------------------------------------- материалы и сцена

const sourceOf = ({ source, extensions }: Gltf['textures'][number]): number | undefined =>
  extensions?.EXT_texture_webp?.source ?? extensions?.EXT_texture_avif?.source ?? source

const checkMaterials = (gltf: Gltf): void => {
  for (const texture of gltf.textures) {
    const source = sourceOf(texture)
    if (source === undefined) throw corrupted('texture has no image')
    at(gltf.images, source)
    if (texture.sampler !== undefined) at(gltf.samplers, texture.sampler)
  }

  // Поле `index` в материале бывает только у ссылки на текстуру
  for (const { index } of walkObjects(gltf.materials)) {
    if (typeof index === 'number') at(gltf.textures, index)
  }
}

const checkSkins = (gltf: Gltf): void => {
  for (const { joints, skeleton, inverseBindMatrices } of gltf.skins) {
    for (const joint of joints) at(gltf.nodes, joint)
    if (skeleton !== undefined) at(gltf.nodes, skeleton)
    if (inverseBindMatrices === undefined) {
      throw unsupported('The model has an incomplete armature. Apply the armature and export again')
    }

    const { type, componentType, count } = at(gltf.accessors, inverseBindMatrices)
    if (type !== 'MAT4' || componentType !== 5126 || count < joints.length) throw corrupted('wrong bind matrices')
  }
}

/** Проверяет, что узлы образуют деревья, и измеряет сцену, которую показывает сайт. */
const checkNodes = (gltf: Gltf): { roots: number[]; depth: number; triangles: number } => {
  const { nodes, scenes } = gltf
  const hasParent = new Set<number>()

  for (const { mesh, skin, children = [] } of nodes) {
    if (mesh !== undefined) at(gltf.meshes, mesh)
    if (skin !== undefined) at(gltf.skins, skin)

    for (const child of children) {
      at(nodes, child)
      if (hasParent.has(child)) throw corrupted('node has two parents')
      hasParent.add(child)
    }
  }

  // Родитель у каждого узла один, поэтому узлы, до которых не дойти от корней, замкнуты в цикл
  const treeRoots = nodes.map((_, i) => i).filter((i) => !hasParent.has(i))
  const { visited, depth } = visitTree(gltf, treeRoots)
  if (visited.length !== nodes.length) throw corrupted('nodes form a cycle')

  const roots = scenes.length > 0 ? [...new Set(at(scenes, gltf.scene).nodes)] : []
  if (roots.some((i) => i >= nodes.length || hasParent.has(i))) throw corrupted('wrong scene nodes')

  const sceneNodes = visitTree(gltf, roots).visited.map((i) => nodes[i])
  assertNoMorphs(gltf, sceneNodes)

  const meshTriangles = gltf.meshes.map((mesh) => countMeshTriangles(gltf, mesh))
  const triangles = sum(sceneNodes.map(({ mesh }) => (mesh === undefined ? 0 : meshTriangles[mesh])))
  if (triangles === 0) throw unsupported('The model has no surface to show: there are no triangles in the scene')

  return { roots, depth, triangles }
}

const visitTree = (gltf: Gltf, roots: number[]): { visited: number[]; depth: number } => {
  const visited: number[] = []
  let level = roots
  let depth = 0

  while (level.length > 0) {
    for (const i of level) visited.push(i)
    level = level.flatMap((i) => gltf.nodes[i].children ?? [])
    depth += 1
  }

  return { visited, depth }
}

/**
 * Морф-формы сайт не двигает, поэтому в результат они не попадают. При нулевых весах форма от этого не меняется, а с
 * действующим маска показалась бы не такой, какой её видит автор.
 */
const assertNoMorphs = (gltf: Gltf, sceneNodes: Gltf['nodes']): void => {
  for (const { mesh: index, weights } of sceneNodes) {
    if (index === undefined) continue

    const mesh = gltf.meshes[index]
    const isActive = (weights ?? mesh.weights ?? []).some((weight) => weight !== 0)
    if (isActive && mesh.primitives.some(({ targets }) => targets !== undefined)) {
      throw unsupported('The model uses shape keys. Apply the shape keys and export again')
    }
  }
}

const countMeshTriangles = (gltf: Gltf, { primitives }: Gltf['meshes'][number]): number =>
  sum(
    primitives.map(({ mode, indices, attributes }) =>
      countTriangles(mode, gltf.accessors[indices ?? attributes.POSITION].count)
    )
  )
