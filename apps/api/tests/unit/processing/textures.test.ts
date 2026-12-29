import { Document } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'

import { compressTextures } from '#src/models/processing/textures'

import { createPng } from '../../fixtures/images'

describe('compressTextures', () => {
  it('после повреждённой текстуры новых не берёт, а начатые доводит до конца', async () => {
    const document = new Document()
    const png = await createPng({ width: 128, pixel: (x, y) => [(x * y) % 256, x, y] })
    const textures = Array.from({ length: 6 }, () => document.createTexture().setImage(png).setMimeType('image/png'))

    // Без картинки отказ приходит раньше, чем сожмётся любая другая: начаты ровно первые три
    textures[1].setImage(new Uint8Array()).setMimeType('image/damaged')

    await expect(compressTextures(document, { maxSide: 4096 })).rejects.toThrow()
    expect(textures.map((texture) => texture.getMimeType())).toEqual([
      'image/webp',
      'image/damaged',
      'image/webp',
      'image/png',
      'image/png',
      'image/png',
    ])
  })
})
