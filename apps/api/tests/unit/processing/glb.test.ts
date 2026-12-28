import { describe, expect, it } from 'vitest'

import { assertResultSize, readGlb } from '#src/models/processing/glb'
import { MODEL_MAX_BYTES } from '@maskshowroom/contracts/constants'

import { BIN_CHUNK, JSON_CHUNK, packChunks } from '../../fixtures/glb'

/** Считает, сколько частей файла вырезал читатель. */
class CountingBytes extends Uint8Array {
  static slices = 0

  override subarray(start?: number, end?: number): Uint8Array<ArrayBuffer> {
    CountingBytes.slices += 1
    return new Uint8Array(this.buffer, this.byteOffset, this.byteLength).subarray(start, end)
  }
}

describe('readGlb', () => {
  it('не накапливает лишние части файла', () => {
    const empty = { type: 0, data: new Uint8Array() }
    const file = packChunks([
      { type: JSON_CHUNK, data: Buffer.from('{}') },
      { type: BIN_CHUNK, data: Uint8Array.of(1, 2, 3, 4) },
      ...new Array<typeof empty>(10_000).fill(empty),
    ])

    const { json, bin } = readGlb(new CountingBytes(file))

    expect(json).toEqual({})
    expect(bin).toEqual(Uint8Array.of(1, 2, 3, 4))
    expect(CountingBytes.slices).toBe(2)
  })

  it('проверяет границы и тех частей, которые пропускает', () => {
    const file = packChunks([
      { type: JSON_CHUNK, data: Buffer.from('{}') },
      { type: BIN_CHUNK, data: new Uint8Array(4) },
      { type: 0, data: new Uint8Array(4) },
    ])
    new DataView(file.buffer).setUint32(file.byteLength - 12, 5, true)

    expect(() => readGlb(file)).toThrow('damaged')
  })
})

describe('assertResultSize', () => {
  it('отказывает из-за текстур, а не из-за размера загруженного файла', () => {
    expect(() => assertResultSize(new Uint8Array(MODEL_MAX_BYTES))).not.toThrow()
    expect(() => assertResultSize(new Uint8Array(MODEL_MAX_BYTES + 1))).toThrow(
      expect.objectContaining({
        code: 'model_unsupported',
        message: 'The model takes 91 MB after processing, the limit is 90 MB. Use fewer or smaller textures',
      })
    )
  })
})
