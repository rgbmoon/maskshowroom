import type { Document, vec3 } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'

import {
  SHADOW_ACCEPTED_TRIANGLES,
  SHADOW_MIN_TRIANGLES,
  SHADOW_TARGET_TRIANGLES,
} from '#src/models/processing/constants'
import { processModel } from '#src/models/processing/process-model'
import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

import { createFace, splitFace, toFacets } from '../../fixtures/face'
import type { GlbBuilder } from '../../fixtures/glb'
import { unpackGlb } from '../../fixtures/glb'
import { createMask, createNoise, createSurface } from '../../fixtures/masks'
import type { Surface } from '../../fixtures/masks'
import { createOni } from '../../fixtures/oni'
import { listBorders, listShadowTriangles, listTriangles, readModel } from '../../fixtures/read-model'
import { castShadow, differenceOf, listHoles } from '../../fixtures/silhouette'

const FACE = createFace({ cells: 130, hasSeam: true })

const processed = async (mask: GlbBuilder) => {
  const { glb, ...rest } = await processModel(mask.build())
  return { ...rest, glb, document: await readModel(glb) }
}

const countShadow = (document: Document): number => listShadowTriangles(document).length

/** Тени самой маски и копии: насколько они разошлись и сколько света осталось в прорезях. */
const compareShadows = (visible: vec3[][], copy: vec3[][]) => {
  const [expected, actual] = [castShadow(visible), castShadow(copy)]
  // Щель в пару точек между ухом и щекой — не глаз
  const [before, after] = [expected, actual].map((shadow) => listHoles(shadow).filter((area) => area > 50))
  return { difference: differenceOf(expected, actual), before, after }
}

/** Два глаза открыты, край и рога на месте. */
const expectSameShadow = (visible: vec3[][], copy: vec3[][]): void => {
  const { difference, before, after } = compareShadows(visible, copy)

  expect(difference).toBeLessThan(0.01)
  expect(before).toHaveLength(2)
  expect(after).toHaveLength(2)
  before.forEach((area, i) => expect(after[i] / area).toBeGreaterThan(0.9))
}

/** Личина, у которой каждая вершина держится за кости. Узел сдвинут: на маску со скелетом он не действует. */
const createSkinnedMask = (jointAt: (x: number) => number[], weights: number[]): GlbBuilder => {
  const mask = createMask({ surface: FACE })
  const count = FACE.position.length / 3
  const each = (pick: (vertex: number) => number[]): number[] => Array.from({ length: count }, (_, i) => pick(i)).flat()
  const { attributes } = mask.json.meshes[0].primitives[0]
  attributes.JOINTS_0 = mask.addAccessor(Uint8Array.from(each((i) => jointAt(FACE.position[i * 3]))), 'VEC4')
  attributes.WEIGHTS_0 = mask.addAccessor(Float32Array.from(each(() => weights)), 'VEC4')

  // Кости в начале стоят на x = ±1, а поза поворачивает их на 90° вокруг Z и поднимает
  const bindOf = (x: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, 0, 0, 1]
  const binds = Float32Array.from([...bindOf(-1), ...bindOf(1)])
  mask.json.skins = [{ joints: [2, 3], inverseBindMatrices: mask.addAccessor(binds, 'MAT4') }]
  mask.json.nodes[0] = { mesh: 0, skin: 0, translation: [7, 7, 7] }
  const [sin, cos] = [Math.SQRT1_2, Math.SQRT1_2]
  mask.json.nodes.push(
    { children: [2, 3], translation: [0, 0.2, 0], rotation: [0, 0, sin, cos] },
    { translation: [-1, 0, 0] },
    { translation: [1, 0, 0] }
  )
  mask.json.scenes[0].nodes.push(1)
  return mask
}

/** Та же личина в позе скелета. */
const POSED = Array.from({ length: FACE.indices.length / 3 }, (_, i) =>
  [0, 1, 2].map((corner): vec3 => {
    const [x, y, z] = FACE.position.subarray(FACE.indices[i * 3 + corner] * 3)
    return [-y, x + 0.2, z]
  })
)

describe('копия для тени: форма', () => {
  it.each<[string, Surface]>([
    ['гладкая личина', createFace({ cells: 300, hasSeam: true })],
    ['гранёная личина', toFacets(FACE)],
    ['маска с толщиной, рогами, ушами и узкими прорезями', createOni({ cells: 140 })],
  ])('%s бросает ту же тень и из полной версии, и из лёгкой', async (_name, surface) => {
    const { glb, light, report } = await processModel(createMask({ surface }).build())

    expect(report.triangles).toBe(surface.indices.length / 3)
    for (const file of [glb, light].filter((bytes) => bytes !== null)) {
      const document = await readModel(file)
      const copy = listShadowTriangles(document)

      expect(copy.length).toBeLessThanOrEqual(SHADOW_TARGET_TRIANGLES)
      expect(copy.length).toBeGreaterThan(SHADOW_TARGET_TRIANGLES * 0.9)
      expectSameShadow(listTriangles(document), copy)
    }
  })

  it('хранит только положения вершин и номера, а имя есть только у неё', async () => {
    const { glb } = await processed(createMask({ surface: FACE }))
    const { nodes = [], meshes = [] } = unpackGlb(glb).json
    const named = nodes.filter(({ name }) => name !== undefined)

    expect(named).toHaveLength(1)
    expect(named[0].name).toBe(SHADOW_NODE_NAME)
    const { primitives } = meshes[named[0].mesh!]
    expect(primitives).toHaveLength(1)
    expect(Object.keys(primitives[0].attributes)).toEqual(['POSITION'])
    expect(primitives[0]).not.toHaveProperty('material')
  })

  it('сводит части, узлы и отражения в одну сетку без щелей', async () => {
    const [, right] = splitFace(FACE)
    const mask = createMask({ surface: right }, { surface: right })
    mask.json.nodes = [
      { mesh: 0, children: [1], translation: [0.3, 0.1, 0] },
      { scale: [-1, 1, 1], mesh: 1 },
    ]
    mask.json.scenes = [{ nodes: [0] }]

    const { document } = await processed(mask)

    // Два глаза и внешний край
    expect(listBorders(listShadowTriangles(document))).toHaveLength(3)
    expectSameShadow(listTriangles(document), listShadowTriangles(document))
  })

  it('понимает полосы треугольников', async () => {
    const cells = 80
    const surface = createSurface(cells)
    const strip: number[] = []
    for (let row = 0; row < cells; row++) {
      const start = row * (cells + 1)
      // Вырожденные треугольники переводят полосу на следующий ряд
      strip.push(start + cells + 1)
      for (let column = 0; column <= cells; column++) strip.push(start + cells + 1 + column, start + column)
      strip.push(start + cells)
    }
    const mask = createMask({ surface: { ...surface, indices: Uint32Array.from(strip) } })
    mask.json.meshes[0].primitives[0].mode = 5

    const { document } = await processed(mask)
    const copy = listShadowTriangles(document)

    expect(copy.length).toBeLessThanOrEqual(SHADOW_TARGET_TRIANGLES)
    expect(listBorders(copy)).toEqual([expect.closeTo(1, 2)])
  })

  it.each([
    ['каждая вершина на своей кости', (x: number) => [x < 0 ? 0 : 1, 0, 0, 0], [1, 0, 0, 0]],
    ['вершина между костями, веса в сумме не единица', () => [0, 1, 0, 0], [0.6, 0.6, 0, 0]],
    ['без весов: three.js держит вершину за первую кость', () => [1, 0, 0, 0], [0, 0, 0, 0]],
  ])('стоит в позе скелета: %s', async (_name, jointAt, weights) => {
    const { document } = await processed(createSkinnedMask(jointAt, weights))

    expect(countShadow(document)).toBeGreaterThan(0)
    expectSameShadow(POSED, listShadowTriangles(document))
  })
})

describe('копия для тени: когда она нужна', () => {
  it.each([
    { cells: 70, hasCopy: false },
    { cells: 71, hasCopy: true },
  ])('маске в $cells × $cells клеток: $hasCopy', async ({ cells, hasCopy }) => {
    expect(cells ** 2 * 2 >= SHADOW_MIN_TRIANGLES).toBe(hasCopy)

    const { document } = await processed(createMask({ cells }))

    expect(countShadow(document) > 0).toBe(hasCopy)
  })

  it.each(['MASK', 'BLEND'] as const)('не делается, если хоть одна часть прозрачная: %s', async (alphaMode) => {
    const { document } = await processed(createMask({ cells: 100 }, { offset: 2, material: { alphaMode } }))

    expect(countShadow(document)).toBe(0)
  })

  it('не делается, когда форма не отпускает треугольники', async () => {
    const cells = 280
    const { document } = await processed(createMask({ surface: createNoise(cells) }))

    expect(cells ** 2 * 2).toBeGreaterThan(SHADOW_ACCEPTED_TRIANGLES)
    expect(countShadow(document)).toBe(0)
  })

  it('без неё модель всё равно принимается, если позу не посчитать', async () => {
    const { document, report } = await processed(createSkinnedMask(() => [99, 0, 0, 0], [1, 0, 0, 0]))

    expect(countShadow(document)).toBe(0)
    expect(report.triangles).toBe(FACE.indices.length / 3)
  })
})

describe('копия для тени: остальное от неё не меняется', () => {
  it('ни цвет комнаты, ни отчёт её не видят', async () => {
    // Почти чёрная маска: белая копия такой же площади сделала бы комнату светлой
    const material = { pbrMetallicRoughness: { baseColorFactor: [0.01, 0.01, 0.01, 1] } }
    const [without, withCopy] = [
      await processed(createMask({ cells: 60, material })),
      await processed(createMask({ cells: 120, material })),
    ]

    expect(countShadow(without.document)).toBe(0)
    expect(countShadow(withCopy.document)).toBeGreaterThan(0)
    expect(withCopy.roomColor).toBe(without.roomColor)
    expect(withCopy.report).toMatchObject({ triangles: 120 ** 2 * 2, light: { status: 'not_needed' } })
  })

  it('одинаковый файл даёт одинаковые байты', async () => {
    const source = createMask({ surface: FACE }).build()
    const [first, second] = [await processModel(source), await processModel(source)]

    expect(countShadow(await readModel(first.glb))).toBeGreaterThan(0)
    expect(Buffer.compare(first.glb, second.glb)).toBe(0)
  })

  it('готовая модель, загруженная снова, получает новую копию вместо прежней', async () => {
    const first = await processModel(createMask({ surface: FACE }).build())
    const second = await processModel(first.glb)
    const document = await readModel(second.glb)

    expect(second.report.triangles).toBe(first.report.triangles)
    expect(listTriangles(document)).toHaveLength(first.report.triangles)
    expect(countShadow(document)).toBeLessThanOrEqual(SHADOW_TARGET_TRIANGLES)
    expectSameShadow(listTriangles(document), listShadowTriangles(document))
  })

  it('часть маски с таким же именем остаётся видимой', async () => {
    const mask = createMask({ cells: 8 })
    mask.json.nodes[0].name = SHADOW_NODE_NAME

    const { document } = await processed(mask)

    expect(listTriangles(document)).toHaveLength(128)
    expect(countShadow(document)).toBe(0)
  })
})
