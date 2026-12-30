import type { GLTF } from '@gltf-transform/core'
import { beforeAll, describe, expect, it } from 'vitest'

import { checkPreparedModel } from '#src/models/processing/check-prepared-model'
import { writeGlb } from '#src/models/processing/glb'
import { processModel } from '#src/models/processing/process-model'

import { unpackGlb } from '../../fixtures/glb'
import { createMarkedJpeg } from '../../fixtures/images'
import { createMask, texturedMaterial } from '../../fixtures/masks'

const MARKER = 'AUTHOR-MARKER'

const createTexturedMask = async (cells: number) => {
  const mask = createMask({ cells })
  const jpeg = await createMarkedJpeg(MARKER, { pixel: (x, y) => [200, x * 8, y * 8] })

  mask.json.materials[0] = texturedMaterial(mask.addTexture(jpeg, 'image/jpeg'))

  return mask
}

describe('checkPreparedModel', () => {
  let prepared: Awaited<ReturnType<typeof processModel>>

  /** Готовый файл с правкой, которую обработка не оставила бы. */
  const alter = (change: (json: GLTF.IGLTF) => void): Uint8Array => {
    const { json, bin } = unpackGlb(prepared.glb)

    change(json)

    return writeGlb(json, bin)
  }

  beforeAll(async () => {
    // Маска, у которой есть всё сразу: текстура, копия для тени и лёгкая версия
    prepared = await processModel((await createTexturedMask(215)).build())
  })

  it('принимает то, что отдаёт обработка: полную версию и лёгкую', async () => {
    expect(prepared.light).not.toBeNull()
    await expect(checkPreparedModel(prepared.glb)).resolves.toBeUndefined()
    await expect(checkPreparedModel(prepared.light!)).resolves.toBeUndefined()
  })

  it('не принимает файл автора, даже если в нём нет ни имён, ни текстур', async () => {
    for (const mask of [await createTexturedMask(4), createMask()]) {
      await expect(checkPreparedModel(mask.build())).rejects.toMatchObject({ code: 'model_unsupported' })
    }
  })

  it.each<[string, (json: GLTF.IGLTF) => void]>([
    ['авторство', (json) => (json.asset.copyright = MARKER)],
    ['программу', (json) => (json.asset.generator = MARKER)],
    ['имя материала', (json) => (json.materials![0].name = MARKER)],
    ['произвольные данные', (json) => (json.meshes![0].extras = { note: MARKER })],
  ])('не принимает готовый файл, в который дописали %s', async (_name, change) => {
    await expect(checkPreparedModel(alter(change))).rejects.toMatchObject({ code: 'model_unsupported' })
  })

  it('не принимает ссылки наружу и повреждённый файл', async () => {
    const linked = alter((json) => (json.images![0] = { uri: 'https://example.com/a.webp' }))

    await expect(checkPreparedModel(linked)).rejects.toMatchObject({ code: 'model_external_reference' })
    await expect(checkPreparedModel(prepared.glb.subarray(0, -4))).rejects.toMatchObject({ code: 'model_corrupted' })
    await expect(checkPreparedModel(Buffer.from('not a model'))).rejects.toMatchObject({ code: 'model_not_glb' })
  })
})
