import { crc32 } from 'node:zlib'

import type { GLTF } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'

import { DomainError } from '#src/domain-error'
import { processModel } from '#src/models/processing/process-model'
import { MODEL_MAX_BYTES } from '@maskshowroom/contracts/constants'
import type { ErrorCode } from '@maskshowroom/contracts/errors'

import { BIN_CHUNK, JSON_CHUNK, packChunks, packGlb } from '../../fixtures/glb'
import type { GlbBuilder } from '../../fixtures/glb'
import { createPng, solid } from '../../fixtures/images'
import { createMask, texturedMaterial } from '../../fixtures/masks'

const rejectionOf = async (input: Uint8Array): Promise<DomainError> => {
  try {
    await processModel(input)
  } catch (error) {
    if (error instanceof DomainError) return error
    throw error
  }
  throw new Error('processModel accepted a wrong file')
}

/** Правильная маска, испорченная в одном месте. */
const broken = (change: (json: GlbBuilder['json'], builder: GlbBuilder) => void): Uint8Array => {
  const builder = createMask()
  change(builder.json, builder)
  return builder.build()
}

const addSkins = (gltf: GlbBuilder['json'], builder: GlbBuilder, skins: number, joints: number): void => {
  const inverseBindMatrices = builder.addAccessor(new Float32Array(joints * 16), 'MAT4')
  gltf.skins = Array.from({ length: skins }, () => ({ joints: new Array<number>(joints).fill(0), inverseBindMatrices }))
}

const json = (value: unknown): Uint8Array => Buffer.from(JSON.stringify(value))
const EMPTY = { asset: { version: '2.0' } }

const FILES: Record<string, [ErrorCode, () => Uint8Array]> = {
  'больше предела': ['payload_too_large', () => new Uint8Array(MODEL_MAX_BYTES + 1)],

  'пустой файл': ['model_not_glb', () => new Uint8Array()],
  'другой формат': ['model_not_glb', () => Buffer.from('{"asset":{"version":"2.0"}}')],
  'glTF 1.0': ['model_not_glb', () => packChunks([{ type: JSON_CHUNK, data: json(EMPTY) }], { version: 1 })],

  'только сигнатура': ['model_corrupted', () => Buffer.from('glTF')],
  'неверная длина в заголовке': [
    'model_corrupted',
    () => packChunks([{ type: JSON_CHUNK, data: json(EMPTY) }], { length: 1000 }),
  ],
  'первая часть не JSON': ['model_corrupted', () => packChunks([{ type: BIN_CHUNK, data: json(EMPTY) }])],
  'нет частей': ['model_corrupted', () => packChunks([])],
  'слишком большой JSON': ['model_corrupted', () => packGlb({ ...EMPTY, extras: 'x'.repeat(8 * 1024 * 1024) })],
  'не JSON внутри': ['model_corrupted', () => packChunks([{ type: JSON_CHUNK, data: Buffer.from('{oops') }])],
  'глубоко вложенный JSON': [
    'model_corrupted',
    () => packChunks([{ type: JSON_CHUNK, data: Buffer.from('['.repeat(200_000) + ']'.repeat(200_000)) }]),
  ],

  'внешний буфер': [
    'model_external_reference',
    () => packGlb({ ...EMPTY, buffers: [{ uri: 'model.bin', byteLength: 4 }] }),
  ],
  'внешняя картинка': [
    'model_external_reference',
    () => broken((gltf) => gltf.images.push({ uri: 'https://example.com/a.png' })),
  ],
  'адрес, внутри которого есть data:': [
    'model_external_reference',
    () => broken((gltf) => gltf.images.push({ uri: 'https://example.com/data:image/png' })),
  ],
  'внешняя ссылка внутри незнакомого расширения': [
    'model_external_reference',
    () =>
      broken((gltf) => {
        gltf.materials[0].extensions = { EXT_unknown: { layers: [{ uri: 'file:///etc/hosts' }] } }
      }),
  ],

  Draco: ['model_unsupported', () => broken((gltf) => (gltf.extensionsRequired = ['KHR_draco_mesh_compression']))],
  KTX2: ['model_unsupported', () => broken((gltf) => (gltf.extensionsUsed = ['KHR_texture_basisu']))],
  'незнакомое обязательное расширение': [
    'model_unsupported',
    () => broken((gltf) => (gltf.extensionsRequired = ['EXT_unknown'])),
  ],
  'только точки': ['model_unsupported', () => broken((gltf) => (gltf.meshes[0].primitives[0].mode = 0))],
  'меш вне сцены': ['model_unsupported', () => broken((gltf) => (gltf.scenes[0].nodes = []))],
  'картинка неизвестного формата': [
    'model_unsupported',
    () => broken((_, builder) => builder.addTexture(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))),
  ],
  'объект нулевого размера': [
    'model_unsupported',
    () =>
      broken((gltf) => {
        delete gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION].bufferView
      }),
  ],

  'бомба: пустой массив на миллиард точек': [
    'model_unsupported',
    () => broken((gltf) => gltf.accessors.push({ componentType: 5126, count: 1e9, type: 'VEC3' })),
  ],
  'бомба: распаковка meshopt': [
    'model_unsupported',
    () =>
      broken((gltf) => {
        gltf.bufferViews.push({
          buffer: 0,
          byteLength: 4,
          extensions: {
            EXT_meshopt_compression: { buffer: 0, byteLength: 4, byteStride: 256, count: 1e8, mode: 'ATTRIBUTES' },
          },
        })
      }),
  ],
  'бомба: один массив в тысячах примитивов': [
    'model_unsupported',
    () =>
      broken((gltf, builder) => {
        const POSITION = builder.addAccessor(new Float32Array(30_000), 'VEC3')
        gltf.meshes.push({ primitives: Array.from({ length: 4000 }, () => ({ attributes: { POSITION } })) })
      }),
  ],
  'бомба: один меш в тысячах узлов': [
    'model_unsupported',
    () => {
      const builder = createMask({ cells: 60 })
      builder.json.nodes = Array.from({ length: 4000 }, () => ({ mesh: 0 }))
      builder.json.scenes = [{ nodes: builder.json.nodes.map((_, i) => i) }]
      return builder.build()
    },
  ],
  'слишком много узлов': [
    'model_unsupported',
    () => broken((gltf) => gltf.nodes.push(...Array.from({ length: 5000 }, () => ({})))),
  ],
  'слишком глубокая вложенность': [
    'model_unsupported',
    () =>
      broken((gltf) =>
        gltf.nodes.push(...Array.from({ length: 100 }, (_, i) => (i < 99 ? { children: [i + 2] } : {})))
      ),
  ],
  'слишком много картинок': [
    'model_unsupported',
    () => broken((gltf) => gltf.images.push(...Array.from({ length: 65 }, () => ({ bufferView: 0 })))),
  ],

  'действующая морф-форма': [
    'model_unsupported',
    () =>
      broken((gltf) => {
        gltf.meshes[0].primitives[0].targets = [{ POSITION: 0 }]
        gltf.meshes[0].weights = [0.5]
      }),
  ],
  'морф-форма, которую включает узел': [
    'model_unsupported',
    () =>
      broken((gltf) => {
        gltf.meshes[0].primitives[0].targets = [{ POSITION: 0 }]
        gltf.nodes[0].weights = [0.5]
      }),
  ],
  'слишком много скелетов': ['model_unsupported', () => broken((gltf, builder) => addSkins(gltf, builder, 17, 1))],
  'слишком много суставов': ['model_unsupported', () => broken((gltf, builder) => addSkins(gltf, builder, 5, 205))],
  'старые материалы specular-glossiness': [
    'model_unsupported',
    () => broken((gltf) => (gltf.extensionsUsed = ['KHR_materials_pbrSpecularGlossiness'])),
  ],

  'цикл узлов': ['model_corrupted', () => broken((gltf) => gltf.nodes.push({ children: [2] }, { children: [1] }))],
  'узел — свой потомок': ['model_corrupted', () => broken((gltf) => (gltf.nodes[0].children = [0]))],
  'два родителя': [
    'model_corrupted',
    () => broken((gltf) => gltf.nodes.push({ children: [3] }, { children: [3] }, {})),
  ],
  'номер вершины за пределами': [
    'model_corrupted',
    () =>
      broken((gltf, builder) => {
        gltf.meshes[0].primitives[0].indices = builder.addAccessor(Uint16Array.of(0, 1, 60_000), 'SCALAR')
      }),
  ],
  'координата NaN': [
    'model_corrupted',
    () =>
      broken((gltf, builder) => {
        const POSITION = builder.addAccessor(Float32Array.of(0, 0, 0, 1, 0, 0, 0, NaN, 0), 'VEC3')
        gltf.meshes[0].primitives = [{ attributes: { POSITION } }]
      }),
  ],
  'массив длиннее данных': ['model_corrupted', () => broken((gltf) => (gltf.accessors[0].count = 10_000))],
}

/** Все места, где в JSON стоит номер другого элемента. */
const BROKEN_LINKS: Record<string, (gltf: GlbBuilder['json']) => void> = {
  accessor: (gltf) => (gltf.meshes[0].primitives[0].attributes.POSITION = 99),
  indices: (gltf) => (gltf.meshes[0].primitives[0].indices = 99),
  material: (gltf) => (gltf.meshes[0].primitives[0].material = 99),
  mesh: (gltf) => (gltf.nodes[0].mesh = 99),
  skin: (gltf) => (gltf.nodes[0].skin = 99),
  child: (gltf) => (gltf.nodes[0].children = [99]),
  'scene node': (gltf) => (gltf.scenes[0].nodes = [99]),
  scene: (gltf) => (gltf.scene = 99),
  'buffer view': (gltf) => (gltf.accessors[0].bufferView = 99),
  buffer: (gltf) => (gltf.bufferViews[0].buffer = 99),
  texture: (gltf) => (gltf.materials[0] = texturedMaterial(99)),
  'texture in extension': (gltf) =>
    (gltf.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 99 } } }),
  image: (gltf) => gltf.textures.push({ source: 99 }),
}

describe('processModel: отказы', () => {
  it.each(Object.entries(FILES))('%s', async (_, [code, create]) => {
    expect((await rejectionOf(create())).code).toBe(code)
  })

  it.each(Object.entries(BROKEN_LINKS))('ссылка мимо массива: %s', async (_, change) => {
    expect((await rejectionOf(broken(change))).code).toBe('model_corrupted')
  })

  it('слишком большая картинка отклоняется по заголовку', async () => {
    const png = Buffer.from(await createPng(solid([1, 2, 3])))
    // Ширина, высота и контрольная сумма заголовка PNG
    png.writeUInt32BE(16_000, 16)
    png.writeUInt32BE(16_000, 20)
    png.writeUInt32BE(crc32(png.subarray(12, 29)), 29)
    const mask = createMask()
    mask.json.materials[0] = texturedMaterial(mask.addTexture(png))

    expect(await rejectionOf(mask.build())).toMatchObject({
      code: 'model_unsupported',
      message: expect.stringContaining('too large') as string,
    })
  })

  it('подсказывает, что сделать с морф-формой и скелетом', async () => {
    const morph = broken((gltf) => {
      gltf.meshes[0].primitives[0].targets = [{ POSITION: 0 }]
      gltf.meshes[0].weights = [0.5]
    })
    const skins = broken((gltf, builder) => addSkins(gltf, builder, 17, 1))

    expect((await rejectionOf(morph)).message).toContain('Apply the shape keys')
    expect((await rejectionOf(skins)).message).toContain('16')
  })

  it('подсказывает, что сделать с Draco и KTX2', async () => {
    const messageFor = async (extension: string): Promise<string> =>
      (await rejectionOf(broken((gltf) => (gltf.extensionsUsed = [extension])))).message

    expect(await messageFor('KHR_draco_mesh_compression')).toContain('without compression')
    expect(await messageFor('KHR_texture_basisu')).toContain('PNG or JPEG')
  })

  it('не повторяет в сообщении произвольный текст из файла', async () => {
    const { message } = await rejectionOf(broken((gltf) => (gltf.extensionsRequired = ['<b>text</b>'])))

    expect(message).not.toContain('text')
  })

  it('необязательное незнакомое расширение не мешает', async () => {
    const mask = createMask()
    const material: GLTF.IMaterial = { extensions: { EXT_unknown: { value: 1 } } }
    mask.json.materials[0] = material
    mask.json.extensionsUsed = ['EXT_unknown']

    await expect(processModel(mask.build())).resolves.toBeDefined()
  })
})
