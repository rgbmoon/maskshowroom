import sharp from 'sharp'

import { DomainError } from '#src/domain-error'

import { IMAGE_FORMATS, PREVIEW_QUALITY } from './constants'
import type { ImageKind } from './types'

const invalid = (kind: ImageKind): DomainError => {
  const { maxSide } = IMAGE_FORMATS[kind]
  const format = kind === 'preview' ? 'a JPEG' : 'a PNG with transparency'

  return new DomainError('preview_invalid', `The image must be ${format}, up to ${maxSide} × ${maxSide} pixels`)
}

/** Проверяет картинку по содержимому и кодирует заново: метаданные и всё, что дописано к файлу, остаётся в исходнике. */
export const encodeImage = async (input: Uint8Array, kind: ImageKind): Promise<Uint8Array> => {
  const { signature, maxSide } = IMAGE_FORMATS[kind]

  // Сигнатура — до sharp: он сам узнаёт и другие форматы, например SVG, а разбирать их здесь незачем
  if (!signature.every((byte, i) => input[i] === byte)) throw invalid(kind)

  try {
    const image = sharp(input, { limitInputPixels: maxSide ** 2 })
    const { width, height, hasAlpha } = await image.metadata()

    if (Math.max(width, height) > maxSide || (kind === 'cutout' && !hasAlpha)) throw invalid(kind)

    return await (kind === 'preview' ? image.jpeg({ quality: PREVIEW_QUALITY }) : image.png()).toBuffer()
  } catch (error) {
    // Картинка чужая: ошибка декодера означает, что она повреждена
    throw error instanceof DomainError ? error : invalid(kind)
  }
}
