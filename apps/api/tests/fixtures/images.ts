import sharp from 'sharp'

export type Color = readonly number[]

export interface ImageOptions {
  width?: number
  height?: number
  /** Цвет точки: три или четыре числа от 0 до 255. */
  pixel: (x: number, y: number) => Color
}

/** Картинка PNG без потерь. */
export const createPng = async ({ width = 16, height = width, pixel }: ImageOptions): Promise<Uint8Array> => {
  const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => pixel(x, y)))
  const channels = pixel(0, 0).length as 3 | 4

  return new Uint8Array(
    await sharp(Uint8Array.from(rows.flat(2)), { raw: { width, height, channels } })
      .png()
      .toBuffer()
  )
}

/** Квадратная картинка одного цвета, хоть 4096 на сторону. */
export const createPlainPng = async (side: number): Promise<Uint8Array> =>
  new Uint8Array(
    await sharp({ create: { width: side, height: side, channels: 3, background: '#c86432' } })
      .png()
      .toBuffer()
  )

export const solid = (color: Color): ImageOptions => ({ pixel: () => color })

/** Помечает картинку во всех видах метаданных, которые бывают у JPEG. */
export const createMarkedJpeg = async (marker: string, image: ImageOptions): Promise<Uint8Array> => {
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" dc:creator="${marker}"/></rdf:RDF></x:xmpmeta>`
  const jpeg = await sharp(await createPng(image))
    .withExif({ IFD0: { Copyright: marker, Artist: marker, Orientation: '6' } })
    .withXmp(xmp)
    .jpeg({ quality: 95 })
    .toBuffer()

  const segment = (type: number, data: Buffer): Buffer => {
    const head = Buffer.from([0xff, type, 0, 0])
    head.writeUInt16BE(data.byteLength + 2, 2)
    return Buffer.concat([head, data])
  }
  // IPTC: запись 2:80, автор
  const name = Buffer.from(marker)
  const record = Buffer.concat([Buffer.from([0x1c, 2, 80, 0, name.byteLength]), name])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(record.byteLength)
  const iptc = Buffer.concat([
    Buffer.from('Photoshop 3.0\x008BIM\x04\x04\0\0', 'latin1'),
    size,
    record,
    Buffer.alloc(record.byteLength % 2),
  ])

  return new Uint8Array(
    Buffer.concat([
      jpeg.subarray(0, 2),
      segment(0xfe, Buffer.from(`Created by ${marker}`)),
      segment(0xed, iptc),
      jpeg.subarray(2),
    ])
  )
}
