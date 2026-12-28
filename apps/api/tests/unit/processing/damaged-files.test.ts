import { beforeAll, describe, expect, it } from 'vitest'

import { DomainError } from '#src/domain-error'
import { processModel } from '#src/models/processing/process-model'

import { createPng } from '../../fixtures/images'
import { createMask, texturedMaterial } from '../../fixtures/masks'

/** Проходит, если файл принят или отклонён как положено. Чужая ошибка — провал. */
const isHandled = async (input: Uint8Array): Promise<'accepted' | 'rejected'> => {
  try {
    await processModel(input)
    return 'accepted'
  } catch (error) {
    if (error instanceof DomainError && error.code !== 'internal') return 'rejected'
    throw error
  }
}

const flipBit = (source: Uint8Array, bit: number): Uint8Array => {
  const copy = source.slice()
  copy[bit >> 3] ^= 1 << (bit & 7)
  return copy
}

describe('повреждённые файлы', () => {
  let plain: Uint8Array
  let compressed: Uint8Array

  beforeAll(async () => {
    const mask = createMask({ cells: 2 })
    const png = await createPng({ width: 8, pixel: (x, y) => [x * 30, y * 30, 60] })
    mask.json.materials[0] = texturedMaterial(mask.addTexture(png))
    plain = mask.build()
    compressed = (await processModel(plain)).glb
  })

  it('обрезанный в любом месте файл отклоняется', async () => {
    for (const source of [plain, compressed]) {
      for (let length = 0; length < source.byteLength; length += 13) {
        expect(await isHandled(source.subarray(0, length))).toBe('rejected')
      }
    }
  })

  it('файл, обрезанный с исправленной длиной, не даёт чужой ошибки', async () => {
    for (const source of [plain, compressed]) {
      for (let length = 12; length < source.byteLength; length += 29) {
        const cut = source.slice(0, length)
        new DataView(cut.buffer).setUint32(8, length, true)
        expect(await isHandled(cut)).toBe('rejected')
      }
    }
  })

  // Шаги взаимно просты с восемью: перебор задевает все биты байта
  it.each([
    ['обычный', 'plain', 67],
    ['сжатый', 'compressed', 37],
  ] as const)('испорченный бит не даёт чужой ошибки: %s файл', async (_, name, step) => {
    const source = name === 'plain' ? plain : compressed
    const outcomes = { accepted: 0, rejected: 0 }

    for (let bit = 0; bit < source.byteLength * 8; bit += step) outcomes[await isHandled(flipBit(source, bit))] += 1

    // Перебор задел и структуру, и данные
    expect(outcomes.rejected).toBeGreaterThan(10)
    expect(outcomes.accepted).toBeGreaterThan(10)
  })
})
