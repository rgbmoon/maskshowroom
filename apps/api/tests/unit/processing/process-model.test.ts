import type { vec3 } from '@gltf-transform/core'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { processModel } from '#src/models/processing/process-model'

import { GlbBuilder, unpackGlb } from '../../fixtures/glb'
import { createPng, solid } from '../../fixtures/images'
import { addPart, createMask, createSurface, texturedMaterial } from '../../fixtures/masks'
import { listTriangles, readModel } from '../../fixtures/read-model'

const distance = (a: vec3, b: vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * Треугольники как тройки номеров исходных вершин. Порядок треугольников и первая вершина в них не важны, направление
 * обхода важно. Вершина, ушедшая от исходной дальше `tolerance`, — ошибка.
 */
const describeTriangles = (triangles: vec3[][], originals: vec3[], tolerance: number): string[] =>
  triangles
    .map((triangle) => {
      const ids = triangle.map((point) => {
        const id = originals.findIndex((original) => distance(original, point) <= tolerance)
        if (id < 0) throw new Error(`vertex has moved: ${point.join(', ')}`)
        return id
      })
      const first = ids.indexOf(Math.min(...ids))
      return [0, 1, 2].map((i) => ids[(first + i) % 3]).join('-')
    })
    .sort()

const expectSameShape = async (source: Uint8Array, result: Uint8Array, tolerance: number): Promise<void> => {
  const before = listTriangles(await readModel(source))
  const after = listTriangles(await readModel(result))
  const originals = before.flat()

  expect(after).toHaveLength(before.length)
  expect(describeTriangles(after, originals, tolerance)).toEqual(describeTriangles(before, originals, tolerance))
}

/** Наибольшая ошибка точки: половина шага сетки по каждой из трёх осей и запас на float32. */
const quantizationError = (size: number): number => (size / 65534 / 2) * Math.sqrt(3) * 1.05

const imagesOf = (glb: Uint8Array): { bytes: Uint8Array; mimeType?: string }[] => {
  const { json, bin } = unpackGlb(glb)
  return (json.images ?? []).map(({ bufferView, mimeType }) => {
    const { byteOffset = 0, byteLength } = json.bufferViews![bufferView!]
    return { bytes: bin.subarray(byteOffset, byteOffset + byteLength), mimeType }
  })
}

const pixelsOf = async (image: Uint8Array): Promise<{ data: Buffer; channels: number; width: number }> => {
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true })
  return { data, channels: info.channels, width: info.width }
}

describe('processModel: геометрия', () => {
  it('сохраняет все треугольники и сдвигает вершины не дальше шага квантования', async () => {
    const source = createMask({ cells: 12, size: 2 }).build()
    const { glb } = await processModel(source)

    await expectSameShape(source, glb, quantizationError(2))
    expect(unpackGlb(glb).json.extensionsRequired).toContain('EXT_meshopt_compression')
  })

  it('сохраняет форму у вложенных узлов с поворотом, масштабом и отражением', async () => {
    const mask = createMask({ size: 1 }, { size: 1, offset: 3 })
    mask.json.nodes = [
      { mesh: 0, children: [1], translation: [1, 2, 3], rotation: [0, 0.6, 0, 0.8] },
      { mesh: 1, scale: [-1, 1, 1] },
    ]
    mask.json.scenes = [{ nodes: [0] }]
    const source = mask.build()

    await expectSameShape(source, (await processModel(source)).glb, 1e-4)
  })

  it('не теряет треугольники без индексов, повторы и вырожденные', async () => {
    const builder = new GlbBuilder()
    const a = [0, 0, 0]
    const b = [1, 0, 0]
    const c = [0, 1, 0]
    const positions = Float32Array.from([a, b, c, a, b, c, a, a, b].flat())
    builder.json.meshes.push({ primitives: [{ attributes: { POSITION: builder.addAccessor(positions, 'VEC3') } }] })
    builder.json.nodes.push({ mesh: 0 })
    builder.json.scenes[0].nodes.push(0)

    const { glb } = await processModel(builder.build())

    expect(listTriangles(await readModel(glb))).toHaveLength(3)
  })

  it('принимает собственный результат и не меняет в нём форму', async () => {
    const source = createMask({ size: 1 }, { size: 0.5, offset: 2 }).build()
    const first = await processModel(source)
    const second = await processModel(first.glb)

    await expectSameShape(source, second.glb, 2 * quantizationError(1))
  })

  it('принимает координаты, уже сжатые другой программой до целых', async () => {
    const builder = new GlbBuilder()
    const positions = Uint16Array.from([100, 100, 100, 0, 1100, 100, 100, 0, 100, 1100, 100, 0])
    const position = builder.addAccessor(positions, 'VEC3', { count: 3 })
    builder.json.bufferViews[0].byteStride = 8
    Object.assign(builder.json, { extensionsUsed: ['KHR_mesh_quantization'] })
    builder.json.extensionsRequired = ['KHR_mesh_quantization']
    builder.json.meshes.push({ primitives: [{ attributes: { POSITION: position } }] })
    builder.json.nodes.push({ mesh: 0, scale: [0.001, 0.001, 0.001] })
    builder.json.scenes[0].nodes.push(0)
    const source = builder.build()

    await expectSameShape(source, (await processModel(source)).glb, quantizationError(1))
  })

  it('сохраняет положение объекта, сплющенного нулевым масштабом', async () => {
    const mask = createMask({}, { offset: 2 })
    mask.json.nodes[1].scale = [1, 1, 0]
    mask.json.nodes[1].rotation = [0, 0.6, 0, 0.8]
    const source = mask.build()

    await expectSameShape(source, (await processModel(source)).glb, 1e-4)
  })

  it('сохраняет скелет', async () => {
    const mask = createMask({ cells: 1 })
    const [primitive] = mask.json.meshes[0].primitives
    primitive.attributes.JOINTS_0 = mask.addAccessor(new Uint8Array(16), 'VEC4')
    primitive.attributes.WEIGHTS_0 = mask.addAccessor(
      Float32Array.from({ length: 16 }, (_, i) => +(i % 4 === 0)),
      'VEC4'
    )
    const identity = Float32Array.from({ length: 16 }, (_, i) => +(i % 5 === 0))
    mask.json.skins = [{ joints: [1], inverseBindMatrices: mask.addAccessor(identity, 'MAT4') }]
    mask.json.nodes[0].skin = 0
    mask.json.nodes.push({ translation: [0, 1, 0] })
    mask.json.scenes[0].nodes.push(1)

    const { json } = unpackGlb((await processModel(mask.build())).glb)

    expect(json.skins?.[0].joints).toHaveLength(1)
    expect(Object.keys(json.meshes?.[0].primitives[0].attributes ?? {})).toEqual(
      expect.arrayContaining(['JOINTS_0', 'WEIGHTS_0'])
    )
  })

  it('убирает неподвижные морф-формы, сколько бы их ни было', async () => {
    const plain = createMask().build()
    const mask = createMask()
    const target = { POSITION: mask.addAccessor(new Float32Array(75).fill(0.1), 'VEC3') }
    mask.json.meshes[0].primitives[0].targets = new Array<typeof target>(5000).fill(target)
    // Вес узла главнее веса меша
    mask.json.meshes[0].weights = [1]
    mask.json.nodes[0].weights = [0]
    // В сцене этого узла нет, поэтому его веса ни на что не влияют
    mask.json.nodes.push({ mesh: 0 })

    const { glb } = await processModel(mask.build())

    expect(JSON.stringify(unpackGlb(glb).json)).not.toMatch(/"(targets|weights|extras)"/)
    await expectSameShape(plain, glb, quantizationError(1))
  })

  it.each([
    ['все оси', [0, 0, 0]],
    ['одна ось', [1, 1, 0]],
    ['две оси', [0, 0, 1]],
  ])('понимает нулевой масштаб в матрице узла: %s', async (_, [sx, sy, sz]) => {
    // Поворот вокруг Y, синус 0,96 и косинус 0,28, и сдвиг: спрятанная часть не должна попасть в начало координат
    const matrix = [0.28 * sx, 0, -0.96 * sx, 0, 0, sy, 0, 0, 0.96 * sz, 0, 0.28 * sz, 0, 5, 6, 7, 1]
    const mask = createMask({}, {})
    mask.json.nodes[1].matrix = matrix
    const { position } = createSurface(4)
    const expected = Array.from({ length: position.length / 3 }, (__, i): vec3 => {
      const [x, y, z] = position.subarray(i * 3)
      return [0, 1, 2].map(
        (row) => matrix[row] * x + matrix[4 + row] * y + matrix[8 + row] * z + matrix[12 + row]
      ) as vec3
    })

    const document = await readModel((await processModel(mask.build())).glb)
    const points = listTriangles(document)
      .flat()
      .filter(([x]) => x > 2)

    expect(points).toHaveLength(32 * 3)
    for (const point of expected) expect(Math.min(...points.map((other) => distance(point, other)))).toBeLessThan(1e-4)
    for (const point of points) expect(Math.min(...expected.map((other) => distance(point, other)))).toBeLessThan(1e-4)
  })

  it('не применяет к результату пределы загрузки: узлов становится больше', async () => {
    const wide = createMask({ cells: 1 })
    wide.json.nodes = Array.from({ length: 4000 }, (_, i) =>
      i < 2000 ? { mesh: 0, children: [i + 2000] } : { mesh: 0 }
    )
    wide.json.scenes = [{ nodes: Array.from({ length: 2000 }, (_, i) => i) }]

    expect(unpackGlb((await processModel(wide.build())).glb).json.nodes).toHaveLength(6000)
  })

  it('объединяет повторы и убирает то, чего нет в сцене', async () => {
    const mask = createMask({}, {}, { offset: 5 })
    mask.json.nodes[1].translation = [3, 0, 0]
    // Третья маска спрятана: её узел лежит в цепочке, которой нет в сцене
    mask.json.nodes.push({ children: [2] }, { children: [3] })
    mask.json.scenes[0].nodes = [0, 1]
    mask.addTexture(await createPng(solid([1, 2, 3])))

    const { json } = unpackGlb((await processModel(mask.build())).glb)

    expect(json.meshes).toHaveLength(1)
    expect(json.nodes).toHaveLength(2)
    expect(json.images ?? []).toHaveLength(0)
  })

  it('убирает камеры, свет и анимации', async () => {
    const mask = createMask({})
    mask.json.cameras = [{ type: 'perspective', perspective: { yfov: 1, znear: 0.1 } }]
    mask.json.nodes.push({ camera: 0 }, { extensions: { KHR_lights_punctual: { light: 0 } } })
    mask.json.scenes[0].nodes.push(1, 2)
    mask.json.extensionsUsed = ['KHR_lights_punctual']
    mask.json.extensionsRequired = ['KHR_lights_punctual']
    mask.json.extensions = { KHR_lights_punctual: { lights: [{ type: 'point' }] } }
    const time = mask.addAccessor(Float32Array.of(0, 1), 'SCALAR')
    const move = mask.addAccessor(new Float32Array(6), 'VEC3')
    mask.json.animations = [
      {
        samplers: [{ input: time, output: move }],
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
      },
    ]

    const { json } = unpackGlb((await processModel(mask.build())).glb)

    expect(json).not.toHaveProperty('cameras')
    expect(json).not.toHaveProperty('animations')
    expect(json).not.toHaveProperty('extensions')
    expect(json.nodes).toHaveLength(1)
  })
})

describe('processModel: текстуры', () => {
  it('уменьшает большую текстуру до 4096 и переводит в WebP', async () => {
    const mask = createMask()
    mask.json.materials[0] = texturedMaterial(
      mask.addTexture(await createPng({ width: 4100, height: 2, pixel: () => [200, 40, 40] }))
    )

    const [image] = imagesOf((await processModel(mask.build())).glb)
    const { format, width } = await sharp(image.bytes).metadata()

    expect({ format, width, mimeType: image.mimeType }).toEqual({ format: 'webp', width: 4096, mimeType: 'image/webp' })
  })

  it('почти не меняет карту нормалей и не применяет к ней профиль', async () => {
    const pixel = (x: number, y: number): number[] => [(x * 37) % 256, (y * 53) % 256, 200 + ((x * y) % 56)]
    const original = await createPng({ width: 32, pixel })
    const withProfile = await sharp(original).withIccProfile('p3').png().toBuffer()
    const stored = await sharp(withProfile, { ignoreIcc: true }).raw().toBuffer()
    const mask = createMask()
    mask.json.materials[0] = { normalTexture: { index: mask.addTexture(withProfile) } }

    const [image] = imagesOf((await processModel(mask.build())).glb)
    const { data } = await pixelsOf(image.bytes)
    const worst = data.reduce((max, value, i) => Math.max(max, Math.abs(value - stored[i])), 0)

    expect(data).toHaveLength(stored.length)
    expect(worst).toBeLessThanOrEqual(4)
  })

  it('не чернит непрозрачную маску там, где в текстуре альфа равна нулю', async () => {
    const mask = createMask()
    mask.json.materials[0] = texturedMaterial(
      mask.addTexture(await createPng({ width: 4100, height: 2, pixel: () => [200, 40, 40, 0] }))
    )

    const { glb, roomColor } = await processModel(mask.build())
    const { data, channels } = await pixelsOf(imagesOf(glb)[0].bytes)

    expect(channels).toBe(3)
    expect(data[0]).toBeGreaterThan(190)
    expect(Number.parseInt(roomColor.slice(1, 3), 16)).toBeGreaterThan(120)
  })

  it('сохраняет альфу и цвет под ней, когда материал её использует', async () => {
    const mask = createMask()
    // Без точного режима кодировщик залил бы прозрачные блоки одним цветом
    const pixel = (x: number): number[] => (x < 8 ? [200, 40, 40, 0] : [40, 40, 200, x < 16 ? 0 : 255])
    const png = await createPng({ width: 32, pixel })
    mask.json.materials[0] = { ...texturedMaterial(mask.addTexture(png)), alphaMode: 'MASK' }

    const { data, channels } = await pixelsOf(imagesOf((await processModel(mask.build())).glb)[0].bytes)

    expect(channels).toBe(4)
    expect([data[3], data[12 * 4 + 3], data[31 * 4 + 3]]).toEqual([0, 0, 255])
    expect(data[0]).toBeGreaterThan(180)
    expect(data[12 * 4 + 2]).toBeGreaterThan(180)
  })

  it('уменьшает прозрачную текстуру, не смешивая цвет с альфой', async () => {
    const mask = createMask()
    const pixel = (x: number): number[] => [200, 40, 40, x < 2050 ? 0 : 255]
    const png = await createPng({ width: 4100, height: 2, pixel })
    mask.json.materials[0] = { ...texturedMaterial(mask.addTexture(png)), alphaMode: 'BLEND' }

    const { data, channels, width } = await pixelsOf(imagesOf((await processModel(mask.build())).glb)[0].bytes)
    const reds = Array.from({ length: width }, (_, x) => data[x * channels])

    expect({ channels, width }).toEqual({ channels: 4, width: 4096 })
    expect([data[3], data[(width - 1) * 4 + 3]]).toEqual([0, 255])
    expect(Math.min(...reds)).toBeGreaterThan(190)
  })

  it('не поворачивает картинку по EXIF', async () => {
    const png = await createPng({ width: 16, height: 8, pixel: () => [200, 40, 40] })
    const rotated = await sharp(png).withMetadata({ orientation: 6 }).jpeg().toBuffer()
    expect((await sharp(rotated).metadata()).orientation).toBe(6)
    const mask = createMask()
    mask.json.materials[0] = texturedMaterial(mask.addTexture(rotated, 'image/jpeg'))

    const [image] = imagesOf((await processModel(mask.build())).glb)

    expect((await pixelsOf(image.bytes)).width).toBe(16)
  })
})

describe('processModel: повторяемость', () => {
  it('на одинаковый файл отвечает одинаковыми байтами', async () => {
    const mask = createMask({ cells: 8 }, { offset: 2 })
    const png = await createPng({ width: 64, pixel: (x, y) => [x * 4, y * 4, 90] })
    mask.json.materials[0] = texturedMaterial(mask.addTexture(png))
    mask.json.materials[1] = { normalTexture: { index: mask.addTexture(png) } }
    const source = mask.build()

    const [first, second] = [await processModel(source), await processModel(source)]

    expect(Buffer.compare(first.glb, second.glb)).toBe(0)
    expect(first.roomColor).toBe(second.roomColor)
  })

  it('не меняет входные байты и принимает невыровненный буфер', async () => {
    const source = createMask().build()
    const shifted = new Uint8Array(source.byteLength + 1)
    shifted.set(source, 1)
    const copy = shifted.slice()

    const { glb } = await processModel(shifted.subarray(1))

    expect(shifted).toEqual(copy)
    expect(Buffer.compare(glb, (await processModel(source)).glb)).toBe(0)
  })
})

describe('processModel: материалы', () => {
  it('сохраняет расширения материала, которые понимает three.js', async () => {
    const mask = new GlbBuilder()
    const texture = mask.addTexture(await createPng(solid([128, 128, 128])))
    addPart(mask, {
      material: {
        extensions: {
          KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatRoughnessTexture: { index: texture } },
          KHR_materials_ior: { ior: 1.6 },
        },
      },
    })
    mask.json.extensionsUsed = ['KHR_materials_clearcoat', 'KHR_materials_ior']

    const { json } = unpackGlb((await processModel(mask.build())).glb)

    expect(json.materials?.[0].extensions).toMatchObject({
      KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatRoughnessTexture: { index: 0 } },
      KHR_materials_ior: { ior: 1.6 },
    })
  })
  it('сохраняет развёртку, которую выбирает KHR_texture_transform', async () => {
    const mask = createMask()
    mask.json.meshes[0].primitives[0].attributes.TEXCOORD_1 = mask.addAccessor(new Float32Array(50).fill(0.25), 'VEC2')
    mask.json.materials[0] = {
      pbrMetallicRoughness: {
        baseColorTexture: {
          index: mask.addTexture(await createPng(solid([200, 40, 40]))),
          texCoord: 0,
          extensions: { KHR_texture_transform: { scale: [2, 2], texCoord: 1 } },
        },
      },
    }
    mask.json.extensionsUsed = ['KHR_texture_transform']

    const { glb } = await processModel(mask.build())
    const info = unpackGlb(glb).json.materials?.[0].pbrMetallicRoughness?.baseColorTexture
    const [primitive] = (await readModel(glb)).getRoot().listMeshes()[0].listPrimitives()
    const uv = primitive.getAttribute(`TEXCOORD_${info?.texCoord ?? 0}`)

    expect(info?.extensions).toEqual({ KHR_texture_transform: { scale: [2, 2] } })
    expect(uv?.getElement(7, [])).toEqual([expect.closeTo(0.25, 4), expect.closeTo(0.25, 4)])
  })

  it('сохраняет касательные и развёртку анизотропному материалу без текстур', async () => {
    const mask = createMask({ material: { extensions: { KHR_materials_anisotropy: { anisotropyStrength: 0.8 } } } })
    mask.json.meshes[0].primitives[0].attributes.TANGENT = mask.addAccessor(
      Float32Array.from({ length: 100 }, (_, i) => +(i % 4 === 0 || i % 4 === 3)),
      'VEC4'
    )
    mask.json.extensionsUsed = ['KHR_materials_anisotropy']

    const { json } = unpackGlb((await processModel(mask.build())).glb)

    expect(Object.keys(json.meshes?.[0].primitives[0].attributes ?? {}).sort()).toEqual([
      'NORMAL',
      'POSITION',
      'TANGENT',
      'TEXCOORD_0',
    ])
  })
})
