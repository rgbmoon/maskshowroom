import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { checkPreparedImage, encodeImage } from '#src/models/encode-image'

import { createMarkedJpeg, createPng } from '../../fixtures/images'

const MARKER = 'AUTHOR-MARKER'
const OPAQUE = [200, 100, 50]
const TRANSPARENT = [200, 100, 50, 0]

const createJpeg = async (width: number, height = width): Promise<Uint8Array> =>
  sharp(await createPng({ width, height, pixel: () => OPAQUE }))
    .jpeg()
    .toBuffer()

/** Узор, который сжимается плохо: конец такого файла — точно картинка, а не заголовки. */
const createNoisyJpeg = async (): Promise<Uint8Array> =>
  sharp(await createPng({ width: 128, pixel: (x, y) => [(x * y) % 256, (x * 37) % 256, (y * 91) % 256] }))
    .jpeg()
    .toBuffer()

describe('encodeImage', () => {
  it('миниатюра: JPEG тех же размеров без метаданных и дописанных данных', async () => {
    const source = await createMarkedJpeg(MARKER, { width: 32, height: 16, pixel: () => OPAQUE })
    const result = await encodeImage(Buffer.concat([source, Buffer.from(MARKER)]), 'preview')
    const metadata = await sharp(result).metadata()

    expect(metadata).toMatchObject({ format: 'jpeg', width: 32, height: 16 })
    expect([metadata.exif, metadata.xmp, metadata.iptc, metadata.icc, metadata.comments]).toEqual(
      Array(5).fill(undefined)
    )
    expect(Buffer.from(result).includes(MARKER)).toBe(false)
  })

  it('вырезка: PNG с прежней прозрачностью и без метаданных', async () => {
    const png = await createPng({ pixel: (x) => (x < 8 ? TRANSPARENT : [...OPAQUE, 255]) })
    const source = await sharp(png)
      .withExif({ IFD0: { Copyright: MARKER } })
      .png()
      .toBuffer()
    const result = await encodeImage(Buffer.concat([source, Buffer.from(MARKER)]), 'cutout')
    const alpha = await sharp(result).extractChannel('alpha').raw().toBuffer()

    expect(source.includes(MARKER)).toBe(true)
    expect(await sharp(result).metadata()).toMatchObject({ format: 'png', width: 16, height: 16, hasAlpha: true })
    expect([alpha[0], alpha[15]]).toEqual([0, 255])
    expect(Buffer.from(result).includes(MARKER)).toBe(false)
  })

  it('принимает наибольший размер', async () => {
    await expect(encodeImage(await createJpeg(512), 'preview')).resolves.toBeDefined()
    await expect(
      encodeImage(await createPng({ width: 256, pixel: () => TRANSPARENT }), 'cutout')
    ).resolves.toBeDefined()
  })

  it.each<[string, 'preview' | 'cutout', () => Promise<Uint8Array>]>([
    ['PNG вместо JPEG', 'preview', () => createPng({ pixel: () => OPAQUE })],
    ['JPEG вместо PNG', 'cutout', () => createJpeg(16)],
    ['PNG без прозрачности', 'cutout', () => createPng({ pixel: () => OPAQUE })],
    ['SVG', 'preview', async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')],
    ['пустой файл', 'preview', async () => new Uint8Array()],
    ['одна сигнатура', 'preview', async () => Uint8Array.of(0xff, 0xd8, 0xff)],
    ['оборванный JPEG', 'preview', async () => (await createNoisyJpeg()).subarray(0, -1000)],
    ['слишком широкий JPEG', 'preview', () => createJpeg(513, 8)],
    ['слишком высокий PNG', 'cutout', () => createPng({ width: 8, height: 257, pixel: () => TRANSPARENT })],
  ])('не принимает: %s', async (_name, kind, create) => {
    await expect(encodeImage(await create(), kind)).rejects.toMatchObject({ code: 'preview_invalid' })
  })
})

describe('checkPreparedImage', () => {
  it('принимает то, что закодировал сайт, и не принимает картинку с метаданными', async () => {
    const marked = await createMarkedJpeg(MARKER, { pixel: () => OPAQUE })
    const cutout = await createPng({ pixel: () => TRANSPARENT })

    await expect(checkPreparedImage(await encodeImage(marked, 'preview'), 'preview')).resolves.toBeUndefined()
    await expect(checkPreparedImage(await encodeImage(cutout, 'cutout'), 'cutout')).resolves.toBeUndefined()
    await expect(checkPreparedImage(marked, 'preview')).rejects.toMatchObject({ code: 'preview_invalid' })
  })

  it('не принимает оборванную картинку', async () => {
    const image = (await encodeImage(await createNoisyJpeg(), 'preview')).subarray(0, -1000)

    await expect(checkPreparedImage(image, 'preview')).rejects.toMatchObject({ code: 'preview_invalid' })
  })
})
