import { PropertyType } from '@gltf-transform/core'
import { dedup } from '@gltf-transform/functions'

import { DomainError } from '#src/domain-error'
import { MODEL_TEXTURE_MAX_SIDE } from '@maskshowroom/contracts/constants'
import { roomColorSchema } from '@maskshowroom/contracts/models'

import { readDocument, writeCheckedModel } from './document'
import { compressGeometry, prepareGeometry } from './geometry'
import { readGlb } from './glb'
import { createLightModel } from './light-model'
import { parseGltf } from './parse-gltf'
import { pickRoomColor } from './room-color'
import { addShadowCopy } from './shadow-copy'
import { measureSurfaceColors } from './surface-colors'
import { checkTextures, compressTextures, listLargeTextures } from './textures'
import type { ProcessedModel } from './types'
import { corrupted, countSceneTriangles } from './utils'

/**
 * Готовит загруженную модель для сайта: проверяет, убирает следы автора, сжимает, выбирает цвет комнаты и, если маска
 * тяжела для телефона, делает лёгкую версию. Одинаковый файл всегда даёт одинаковые байты. Любой отказ — `DomainError`.
 */
export const processModel = async (input: Uint8Array): Promise<ProcessedModel> => {
  try {
    const { textures, triangles, ...full } = await createFullModel(input)
    // Из готового файла, а не из исходника: он уже проверен и очищен, а память исходника к этому времени свободна
    const { glb: light, report } = await createLightModel(full.glb)

    return { ...full, light, report: { triangles, sizeBytes: full.glb.byteLength, textures, light: report } }
  } catch (error) {
    // Файл чужой: ошибка схемы, библиотеки или декодера означает, что он повреждён
    throw error instanceof DomainError ? error : corrupted(error)
  }
}

const createFullModel = async (input: Uint8Array) => {
  const document = await readDocument(parseGltf(readGlb(input)))

  await prepareGeometry(document)
  await checkTextures(document)
  await document.transform(dedup({ propertyTypes: [PropertyType.TEXTURE] }))

  const roomColor = roomColorSchema.parse(pickRoomColor(await measureSurfaceColors(document)))
  const maxSide = MODEL_TEXTURE_MAX_SIDE
  const { length: resized } = await listLargeTextures(document, maxSide)

  await compressTextures(document, { maxSide })
  // После цвета комнаты: копия закрыла бы собой площадь маски. Лёгкой версии она достаётся отсюда же
  await addShadowCopy(document)
  await compressGeometry(document)

  return {
    glb: await writeCheckedModel(document),
    roomColor,
    triangles: countSceneTriangles(document),
    textures: { total: document.getRoot().listTextures().length, resized, maxSide },
  }
}
