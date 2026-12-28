import { createHash } from 'node:crypto'

import { PropertyType } from '@gltf-transform/core'
import type { Accessor, Document, Node } from '@gltf-transform/core'
import { EXTMeshoptCompression } from '@gltf-transform/extensions'
import { dedup, dequantize, prune, quantize, reorder, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'

import { VERTEX_BITS } from './constants'
import { corrupted, unsupported } from './utils'

/** Приводит документ к виду, с которым работают остальные шаги: координаты — числа с плавающей точкой, лишнего нет. */
export const prepareGeometry = async (document: Document): Promise<void> => {
  removeHiddenNodes(document)

  // Квантование рассчитано на обычные координаты: уже сжатые оно сдвинуло бы
  await document.transform(
    dequantize({ pattern: /^POSITION$/ }),
    prune({ keepSolidTextures: true, keepAttributes: hasAnisotropy(document) })
  )
  checkVertices(document)
}

/** Сжимает геометрию. Треугольники остаются все: точность вершин падает до шага квантования, форма не упрощается. */
export const compressGeometry = async (document: Document): Promise<void> => {
  const { MATERIAL, MESH, SKIN } = PropertyType

  dedupAccessors(document)
  await document.transform(
    dedup({ propertyTypes: [MATERIAL, MESH, SKIN] }),
    // Объединяет только полностью совпадающие вершины
    weld(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({
      quantizePosition: VERTEX_BITS.position,
      quantizeNormal: VERTEX_BITS.normal,
      quantizeTexcoord: VERTEX_BITS.texcoord,
      quantizeColor: VERTEX_BITS.color,
      cleanup: false,
    })
  )
  dedupAccessors(document)
  await document.transform(prune({ keepAttributes: true, keepSolidTextures: true }))

  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
}

/** Анизотропия и без текстур берёт направление из касательных или развёртки, а чистка считает их лишними. */
const hasAnisotropy = (document: Document): boolean =>
  document
    .getRoot()
    .listMaterials()
    .some((material) => material.getExtension('KHR_materials_anisotropy'))

/** Убирает узлы, которых нет в показываемой сцене: посетителю незачем получать спрятанные части. */
const removeHiddenNodes = (document: Document): void => {
  const root = document.getRoot()
  const used = new Set<Node>(root.listSkins().flatMap((skin) => skin.listJoints()))
  for (const scene of root.listScenes()) scene.traverse((node) => used.add(node))

  for (const node of root.listNodes()) {
    if (!used.has(node)) node.dispose()
  }
}

/** То, чего не видно по JSON: номера вершин и сами координаты. */
const checkVertices = (document: Document): void => {
  const checked = new Set<Accessor>()

  for (const mesh of document.getRoot().listMeshes()) {
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]

    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute('POSITION')
      if (!position) throw corrupted('primitive has no positions')

      if (!checked.has(position) && !position.getArray()?.every(Number.isFinite)) throw corrupted('wrong position')
      checked.add(position)

      const count = position.getCount()
      if (
        primitive
          .getIndices()
          ?.getArray()
          ?.some((index) => index >= count)
      )
        throw corrupted('wrong vertex index')

      const low = position.getMin([])
      const high = position.getMax([])
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], low[i])
        max[i] = Math.max(max[i], high[i])
      }
    }

    if (max.every((value, i) => value === min[i])) {
      throw unsupported('The model has an object of zero size. Delete it and export again')
    }
  }
}

/** Объединяет одинаковые массивы по хэшу. Библиотечный `dedup` сравнивает их попарно, на чужом файле это минуты. */
const dedupAccessors = (document: Document): void => {
  const known = new Map<string, Accessor>()
  const keys = new Map<Accessor, string>()

  const canonical = (accessor: Accessor, usage: string): Accessor => {
    let key = keys.get(accessor)
    if (key === undefined) {
      const array = accessor.getArray()
      if (!array) return accessor
      const hash = createHash('sha256').update(array).digest('hex')
      key = [accessor.getType(), accessor.getComponentType(), accessor.getNormalized(), hash].join(':')
      keys.set(accessor, key)
    }

    const same = known.get(`${usage}:${key}`)
    if (!same) known.set(`${usage}:${key}`, accessor)
    return same ?? accessor
  }

  for (const primitive of document
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())) {
    const indices = primitive.getIndices()
    if (indices) primitive.setIndices(canonical(indices, 'index'))

    for (const semantic of primitive.listSemantics()) {
      const attribute = primitive.getAttribute(semantic)
      if (attribute) primitive.setAttribute(semantic, canonical(attribute, 'vertex'))
    }
  }
}
