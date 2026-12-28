import { crc32, deflateSync } from 'node:zlib'

export type Rgb = readonly [number, number, number]

/** Одноцветная картинка PNG. */
export const createPng = (side: number, [r, g, b]: Rgb): Buffer => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(side, 0)
  header.writeUInt32BE(side, 4)
  // Восемь бит на канал, RGB
  header.set([8, 2], 8)

  const row = Buffer.alloc(1 + side * 3)
  for (let x = 0; x < side; x++) row.set([r, g, b], 1 + x * 3)

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: side }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const [length, checksum] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(data.length)
  checksum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, checksum])
}
