import sharp from 'sharp'

import { DomainError } from '#src/domain-error'
import { hasImageTraces } from '#src/models/utils'
import { MODEL_TEXTURE_MAX_SIDE, SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

import { readGlb } from './glb'
import { parseGltf } from './parse-gltf'
import { corrupted, unsupported, walkObjects } from './utils'

/** Поля, которые обработка удаляет: по ним видно файл, который её не проходил. */
const TRACE_FIELDS = ['copyright', 'generator', 'extras', 'name']

/**
 * Проверяет модель, которую уже обработал другой сайт. Она сохраняется байт в байт: вторая обработка сжала бы её ещё раз и
 * дала бы другой хэш. Геометрию не распаковывает, поэтому памяти почти не занимает. Любой отказ — `DomainError`.
 */
export const checkPreparedModel = async (input: Uint8Array): Promise<void> => {
  try {
    const content = readGlb(input)
    const { json, resources } = parseGltf(content, { limits: false })

    // Геометрию обработка сжимает всегда: несжатая досталась бы посетителю в несколько раз тяжелее
    if (!json.extensionsRequired?.includes('EXT_meshopt_compression') || hasTraces(content.json)) throw notPrepared()

    for (const [name, data] of Object.entries(resources)) {
      if (name.startsWith('__image-')) await checkTexture(data)
    }
  } catch (error) {
    throw error instanceof DomainError ? error : corrupted(error)
  }
}

const notPrepared = (): DomainError =>
  unsupported('The model has not been prepared by a site. Upload it in the admin panel instead')

const hasTraces = (json: unknown): boolean => {
  for (const object of walkObjects(json)) {
    if (TRACE_FIELDS.some((field) => field in object && object[field] !== SHADOW_NODE_NAME)) return true
  }

  return false
}

const checkTexture = async (data: Uint8Array): Promise<void> => {
  // Размер проверяется ниже, а сама картинка здесь не распаковывается
  const metadata = await sharp(data, { limitInputPixels: false }).metadata()

  if (
    metadata.format !== 'webp' ||
    Math.max(metadata.width, metadata.height) > MODEL_TEXTURE_MAX_SIDE ||
    hasImageTraces(metadata)
  ) {
    throw notPrepared()
  }
}
