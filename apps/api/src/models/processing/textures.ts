import { TextureChannel } from '@gltf-transform/core'
import type { Document, Texture } from '@gltf-transform/core'
import { EXTTextureWebP } from '@gltf-transform/extensions'
import { listTextureChannels, listTextureSlots } from '@gltf-transform/functions'
import sharp from 'sharp'
import type { Sharp, SharpOptions } from 'sharp'

import {
  COLOR_SAMPLE_SIDE,
  COLOR_TEXTURE_QUALITY,
  DATA_TEXTURE_QUALITY,
  IMAGE_MAX_PIXELS,
  IMAGES_MAX_PIXELS,
  TEXTURE_CONCURRENCY,
} from './constants'
import type { TextureOptions } from './types'
import { corrupted, unsupported } from './utils'

/** glTF велит не учитывать цветовой профиль картинки. Ориентацию из EXIF sharp без просьбы не применяет. */
const DECODE_OPTIONS: SharpOptions = { ignoreIcc: true, failOn: 'error', limitInputPixels: IMAGE_MAX_PIXELS }

const COLOR_SLOT = /color|emissive/i

/** Проверяет размеры всех текстур по заголовкам, до распаковки. */
export const checkTextures = async (document: Document): Promise<void> => {
  let total = 0

  for (const texture of document.getRoot().listTextures()) {
    const { width, height } = await sharp(imageOf(texture), { ...DECODE_OPTIONS, limitInputPixels: false }).metadata()
    const pixels = width * height
    total += pixels

    if (pixels > IMAGE_MAX_PIXELS) {
      throw unsupported('The model has a texture that is too large. The limit is 8192 × 8192 pixels')
    }
  }

  if (total > IMAGES_MAX_PIXELS) {
    throw unsupported('The model has too many large textures. Use fewer textures or make them smaller')
  }
}

/** Текстуры, которые больше предела хотя бы по одной стороне. */
export const listLargeTextures = async (document: Document, maxSide: number): Promise<Texture[]> => {
  const large: Texture[] = []

  for (const texture of document.getRoot().listTextures()) {
    const { width, height } = await sharp(imageOf(texture), DECODE_OPTIONS).metadata()
    if (Math.max(width, height) > maxSide) large.push(texture)
  }

  return large
}

/**
 * Пережимает текстуры в WebP и уменьшает до предела. Метаданные sharp в результат не переносит: EXIF, XMP, IPTC, ICC и
 * комментарии остаются в исходнике.
 */
export const compressTextures = async (
  document: Document,
  { textures = document.getRoot().listTextures(), maxSide }: TextureOptions
): Promise<void> => {
  // Одна очередь на всех: освободившийся берёт следующую текстуру
  const queue = textures.values()
  const failures: unknown[] = []
  const work = async (): Promise<void> => {
    for (const texture of queue) {
      try {
        await compressTexture(texture, maxSide)
      } catch (error) {
        failures.push(error)
      }
      if (failures.length > 0) return
    }
  }

  // Начатое дожидаемся и после ошибки: иначе следующая загрузка легла бы поверх ещё занятой памяти
  await Promise.all(Array.from({ length: TEXTURE_CONCURRENCY }, work))
  if (failures.length > 0) throw failures[0]

  if (textures.length > 0) document.createExtension(EXTTextureWebP).setRequired(true)
}

const compressTexture = async (texture: Texture, maxSide: number): Promise<void> => {
  const isColor = listTextureSlots(texture).every((slot) => COLOR_SLOT.test(slot))
  const usesAlpha = listTextureChannels(texture).includes(TextureChannel.A)
  const image = await shrinkTexture(texture, usesAlpha, maxSide)

  const webp = await image
    .webp({
      // `exact` сохраняет цвет под прозрачными точками: без него по краям выреза видна тёмная кайма
      exact: usesAlpha,
      ...(isColor
        ? { quality: COLOR_TEXTURE_QUALITY, smartSubsample: true }
        : { quality: DATA_TEXTURE_QUALITY, nearLossless: true }),
    })
    .toBuffer()

  texture.setImage(new Uint8Array(webp)).setMimeType('image/webp')
}

/** Уменьшает текстуру до предела. Цвет и альфу — порознь: иначе цвет под прозрачными точками стал бы чёрным. */
const shrinkTexture = async (texture: Texture, usesAlpha: boolean, maxSide: number): Promise<Sharp> => {
  const image = sharp(imageOf(texture), DECODE_OPTIONS)
  const { width, height, hasAlpha } = await image.metadata()
  if (Math.max(width, height) <= maxSide) return openTexture(texture, usesAlpha)

  const size = { width: maxSide, height: maxSide, fit: 'inside' } as const
  const color = (await openTexture(texture, false)).resize(size)
  if (!usesAlpha || !hasAlpha) return color

  const alpha = (await decode(image.extractChannel('alpha'))).resize(size).toColourspace('b-w')
  return (await decode(color)).joinChannel(await alpha.png().toBuffer())
}

/** Уменьшенная копия текстуры для подсчёта цвета: RGBA, по байту на канал, sRGB. */
export const readTexturePixels = async (texture: Texture, usesAlpha: boolean): Promise<Uint8Array> => {
  const image = await openTexture(texture, usesAlpha)

  return image
    .resize({ width: COLOR_SAMPLE_SIDE, height: COLOR_SAMPLE_SIDE, fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer()
}

/**
 * Открывает текстуру и отбрасывает альфу, которую материал не использует. Отдельным проходом: при уменьшении sharp
 * умножает цвет на альфу, и непрозрачная маска почернела бы там, где в файле альфа равна нулю.
 */
const openTexture = async (texture: Texture, usesAlpha: boolean): Promise<Sharp> => {
  const image = sharp(imageOf(texture), DECODE_OPTIONS)
  if (usesAlpha || !(await image.metadata()).hasAlpha) return image

  return decode(image.removeAlpha())
}

/** Выполняет накопленные действия и начинает новый проход с готовых точек. */
const decode = async (image: Sharp): Promise<Sharp> => {
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true })
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
}

const imageOf = (texture: Texture): Uint8Array => {
  const image = texture.getImage()
  if (!image) throw corrupted('texture has no image')
  return image
}
