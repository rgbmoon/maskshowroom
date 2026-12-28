import { PropertyType } from '@gltf-transform/core'
import { dedup } from '@gltf-transform/functions'

import { DomainError } from '#src/domain-error'
import { roomColorSchema } from '@maskshowroom/contracts/models'

import { readDocument, writeDocument } from './document'
import { compressGeometry, prepareGeometry } from './geometry'
import { assertResultSize, readGlb } from './glb'
import { parseGltf } from './parse-gltf'
import { pickRoomColor } from './room-color'
import { measureSurfaceColors } from './surface-colors'
import { checkTextures, compressTextures } from './textures'
import type { ProcessedModel } from './types'
import { corrupted } from './utils'

/**
 * Готовит загруженную модель для сайта: проверяет, убирает следы автора, сжимает и выбирает цвет комнаты. Одинаковый
 * файл всегда даёт одинаковые байты. Любой отказ — `DomainError`.
 */
export const processModel = async (input: Uint8Array): Promise<ProcessedModel> => {
  try {
    return await run(input)
  } catch (error) {
    // Файл чужой: ошибка схемы, библиотеки или декодера означает, что он повреждён
    throw error instanceof DomainError ? error : corrupted(error)
  }
}

const run = async (input: Uint8Array): Promise<ProcessedModel> => {
  const document = await readDocument(parseGltf(readGlb(input)))

  await prepareGeometry(document)
  await checkTextures(document)
  await document.transform(dedup({ propertyTypes: [PropertyType.TEXTURE] }))

  const roomColor = roomColorSchema.parse(pickRoomColor(await measureSurfaceColors(document)))

  await compressTextures(document)
  await compressGeometry(document)
  const glb = await writeDocument(document)

  assertResultSize(glb)
  // Структура проверяется так же, как при загрузке: сломанный файл не должен дойти до посетителя
  parseGltf(readGlb(glb, { limits: false }), { limits: false })

  return { glb, roomColor }
}
