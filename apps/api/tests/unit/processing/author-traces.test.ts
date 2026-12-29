import type { GLTF } from '@gltf-transform/core'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { processModel } from '#src/models/processing/process-model'
import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

import { unpackGlb } from '../../fixtures/glb'
import { createMarkedJpeg, createPng } from '../../fixtures/images'
import { createMask, texturedMaterial } from '../../fixtures/masks'

const MARKER = 'AUTHOR-MARKER'
const EXTRAS = { extras: { note: MARKER, nested: { [MARKER]: [MARKER] } } }
const NAMED = { name: MARKER, ...EXTRAS }

/** Ставит метку везде, где формат разрешает имя, `extras` или свободный текст. */
const createMarkedMask = async (cells: number): Promise<Uint8Array> => {
  const mask = createMask({ cells })
  const jpeg = await createMarkedJpeg(MARKER, { pixel: (x, y) => [200, x * 8, y * 8] })
  const png = await sharp(await createPng({ pixel: () => [128, 128, 255] }))
    .withExif({ IFD0: { Copyright: MARKER } })
    .withIccProfile('p3')
    .png()
    .toBuffer()

  const { json } = mask
  const [primitive] = json.meshes[0].primitives
  primitive.attributes[`_${MARKER}`] = primitive.attributes.POSITION
  primitive.targets = [{ POSITION: mask.addAccessor(new Float32Array((cells + 1) ** 2 * 3).fill(0.1), 'VEC3') }]

  json.materials[0] = {
    ...texturedMaterial(mask.addTexture(jpeg, 'image/jpeg')),
    normalTexture: { index: mask.addTexture(png), ...EXTRAS },
    extensions: { KHR_materials_ior: { ior: 1.4, ...NAMED }, EXT_unknown: { author: MARKER } },
  }
  json.samplers = [{}]
  json.textures[0].sampler = 0
  json.cameras = [{ type: 'perspective', perspective: { yfov: 1, znear: 0.1 } }]
  json.nodes[0].camera = 0
  const time = mask.addAccessor(Float32Array.of(0, 1), 'SCALAR')
  json.animations = [
    {
      samplers: [{ input: time, output: mask.addAccessor(new Float32Array(6), 'VEC3') }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
    },
  ]

  const lists: (GLTF.IProperty[] | undefined)[] = [
    json.accessors,
    json.animations,
    json.bufferViews,
    json.cameras,
    json.images,
    json.materials,
    json.meshes,
    json.nodes,
    json.samplers,
    json.scenes,
    json.textures,
  ]
  for (const item of lists.flatMap((list) => list ?? [])) Object.assign(item, NAMED)
  Object.assign(primitive, EXTRAS)
  Object.assign(json.meshes[0], { extras: { ...EXTRAS.extras, targetNames: [MARKER] } })
  Object.assign(json, EXTRAS, {
    asset: { version: '2.0', copyright: MARKER, generator: MARKER, ...EXTRAS },
    extensionsUsed: ['KHR_materials_ior', 'KHR_xmp_json_ld', 'EXT_unknown'],
    extensions: { KHR_xmp_json_ld: { packets: [{ 'dc:creator': MARKER }] } },
    [MARKER]: MARKER,
  })

  return mask.build()
}

const countMarkers = (bytes: Uint8Array): number => Buffer.from(bytes).toString('latin1').split(MARKER).length - 1

describe('следы автора', () => {
  it('исчезают из JSON, двоичной части и текстур и полной версии, и лёгкой', async () => {
    const source = await createMarkedMask(215)
    // Без этого тест прошёл бы и на модели, куда метка не попала
    expect(countMarkers(source)).toBeGreaterThan(40)

    const { glb, light } = await processModel(source)
    expect(light).not.toBeNull()

    for (const file of [glb, light!]) {
      const { json, bin } = unpackGlb(file)

      expect(countMarkers(file)).toBe(0)
      expect(json.asset).toEqual({ version: '2.0' })
      expect(JSON.stringify(json)).not.toMatch(/"(extras|copyright|generator)"/)
      // Единственное имя — наше: по нему сайт находит копию для тени
      expect(JSON.stringify(json).match(/"name":[^,}]*/g)).toEqual([`"name":"${SHADOW_NODE_NAME}"`])

      expect(json.images).toHaveLength(2)
      for (const { bufferView } of json.images ?? []) {
        const { byteOffset = 0, byteLength } = json.bufferViews![bufferView!]
        const metadata = await sharp(bin.subarray(byteOffset, byteOffset + byteLength)).metadata()

        expect(metadata).toMatchObject({ format: 'webp', hasProfile: false })
        for (const key of ['exif', 'xmp', 'iptc', 'icc', 'comments']) expect(metadata).not.toHaveProperty(key)
      }
    }
  })

  it('исходная картинка действительно помечена во всех видах метаданных', async () => {
    const metadata = await sharp(await createMarkedJpeg(MARKER, { pixel: () => [1, 2, 3] })).metadata()

    expect(countMarkers(metadata.exif!)).toBe(2)
    expect(countMarkers(metadata.xmp!)).toBe(1)
    expect(countMarkers(metadata.iptc!)).toBe(1)
  })
})
