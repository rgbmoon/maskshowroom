import type { Document } from '@gltf-transform/core'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { LIGHT_ACCEPTED_TRIANGLES } from '#src/models/processing/constants'
import { processModel } from '#src/models/processing/process-model'
import {
  LIGHT_MAX_TRIANGLES,
  LIGHT_TEXTURE_MAX_SIDE,
  MODEL_TEXTURE_MAX_SIDE,
  SHADOW_NODE_NAME,
} from '@maskshowroom/contracts/constants'

import { createFace, EYES_AREA, faceDepth, splitFace, toFacets, uvAt } from '../../fixtures/face'
import { GlbBuilder } from '../../fixtures/glb'
import { createPlainPng } from '../../fixtures/images'
import { addPart, createMask, createNoise, texturedMaterial } from '../../fixtures/masks'
import type { Surface } from '../../fixtures/masks'
import { listBorders, listTriangles, readModel } from '../../fixtures/read-model'

/** Личина чуть больше ста тысяч треугольников. */
const FACE = createFace({ cells: 300, hasSeam: true })
/** Высота личины: доли формы считаются от неё. */
const FACE_SIZE = 1.96

const lightOf = async (source: Uint8Array) => {
  const { light, report } = await processModel(source)
  if (!light) throw new Error(`no light version: ${report.light.status}`)
  return { light, report, document: await readModel(light) }
}

const PNG = await createPlainPng(64)

/** Маска этой формы. Текстура нужна, чтобы обработка не выбросила развёртку как лишнюю. */
const maskOf = (surface: Surface): Uint8Array => {
  const mask = createMask({ surface })
  mask.json.materials[0] = texturedMaterial(mask.addTexture(PNG))
  return mask.build()
}

/** Значение, меньше которого почти все остальные: у сетки всегда найдётся пара вырожденных треугольников. */
const percentile99 = (values: number[]): number => values.sort((a, b) => a - b)[Math.floor(values.length * 0.99)]

/** Насколько середины треугольников отходят от личины: точка, нормаль в градусах и развёртка. */
const measureErrors = (document: Document) => {
  const errors = { shape: [] as number[], normal: [] as number[], uv: [] as number[] }

  for (const node of document.getRoot().listNodes()) {
    if (node.getName() === SHADOW_NODE_NAME) continue
    const m = node.getWorldMatrix()
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const indices = primitive.getIndices()!.getArray()!
      for (let i = 0; i < indices.length; i += 3) {
        const middle = (semantic: string): number[] => {
          const corners = [0, 1, 2].map((corner) =>
            primitive.getAttribute(semantic)!.getElement<number[]>(indices[i + corner], [])
          )
          return corners[0].map((_, axis) => corners.reduce((sum, corner) => sum + corner[axis] / 3, 0))
        }
        const [x, y, z] = middle('POSITION').map((value, axis) => value * m[axis * 5] + m[12 + axis])
        const normal = middle('NORMAL')
        const [u, v] = middle('TEXCOORD_0')

        const step = 1e-4
        const slope = [
          (faceDepth(x - step, y) - faceDepth(x + step, y)) / (2 * step),
          (faceDepth(x, y - step) - faceDepth(x, y + step)) / (2 * step),
          1,
        ]
        const cosine =
          slope.reduce((sum, value, axis) => sum + value * normal[axis], 0) /
          Math.hypot(...slope) /
          Math.hypot(...normal)
        errors.shape.push(Math.abs(z - faceDepth(x, y)) / FACE_SIZE)
        errors.normal.push((Math.acos(Math.min(1, cosine)) * 180) / Math.PI)
        // На шве середина принадлежит одному из двух кусков развёртки
        errors.uv.push(
          Math.min(
            ...[false, true].map((isTurned) => {
              const expected = uvAt(x, y, isTurned)
              return Math.hypot(u - expected[0], v - expected[1])
            })
          )
        )
      }
    }
  }

  return errors
}

describe('лёгкая версия: форма', () => {
  it.each([
    ['гладкая сетка', FACE],
    ['гранёная сетка: у каждого треугольника свои вершины', toFacets(FACE)],
  ])('%s сохраняет прорези, край, нормали и развёртку', async (_name, surface) => {
    const { light, report, document } = await lightOf(maskOf(surface))
    const count = listTriangles(document).length
    const borders = listBorders(listTriangles(document))
    const [outline] = listBorders(listTriangles(await readModel(maskOf(FACE)))).slice(-1)
    const { shape, normal, uv } = measureErrors(document)

    expect(count).toBeLessThanOrEqual(LIGHT_MAX_TRIANGLES)
    expect(count).toBeGreaterThan(LIGHT_MAX_TRIANGLES * 0.95)
    expect(report).toMatchObject({
      triangles: surface.indices.length / 3,
      light: { status: 'made', triangles: count, sizeBytes: light.byteLength },
    })

    // Два глаза и внешний край. Разошедшийся шов развёртки дал бы четвёртый
    expect(borders).toHaveLength(3)
    expect(Math.abs((borders[0] + borders[1]) / EYES_AREA - 1)).toBeLessThan(0.01)
    expect(Math.abs(borders[2] / outline - 1)).toBeLessThan(0.001)

    expect(Math.max(...shape)).toBeLessThan(0.002)
    expect(percentile99(shape)).toBeLessThan(0.0005)
    expect(percentile99(normal)).toBeLessThan(4)
    expect(Math.max(...uv) * LIGHT_TEXTURE_MAX_SIDE).toBeLessThan(2)
  })

  it('на стыке двух частей одного меша не открывается щель', async () => {
    const builder = new GlbBuilder()
    for (const surface of splitFace(FACE)) addPart(builder, { surface })
    const [left, right] = builder.json.meshes
    left.primitives.push(...right.primitives)
    builder.json.meshes.pop()
    builder.json.nodes.pop()
    builder.json.scenes[0].nodes.pop()

    const { document } = await lightOf(builder.build())

    expect(listTriangles(document).length).toBeLessThanOrEqual(LIGHT_MAX_TRIANGLES)
    expect(listBorders(listTriangles(document))).toHaveLength(3)
  })

  it('считает каждый показ меша, а не только сам меш', async () => {
    const mask = createMask({ cells: 150 })
    mask.json.nodes.push({ mesh: 0, translation: [2, 0, 0] })
    mask.json.scenes[0].nodes.push(1)

    const { document } = await lightOf(mask.build())

    expect(listTriangles(document).length).toBeLessThanOrEqual(LIGHT_MAX_TRIANGLES)
  })

  it('одинакова при повторной загрузке', async () => {
    const source = maskOf(FACE)
    const [first, second] = [await lightOf(source), await lightOf(source)]

    expect(Buffer.from(first.light).equals(second.light)).toBe(true)
  })
})

describe('лёгкая версия: когда она нужна', () => {
  it('лёгкой маске не делается', async () => {
    const { light, report } = await processModel(createMask({ cells: 170 }).build())

    expect(light).toBeNull()
    expect(report).toMatchObject({ triangles: 170 ** 2 * 2, light: { status: 'not_needed' } })
  })

  it('не выходит, когда форма не отпускает треугольники', async () => {
    const triangles = 250 ** 2 * 2
    const { light, report } = await processModel(maskOf(createNoise(250)))

    expect(report).toMatchObject({ triangles, light: { status: 'failed', targetTriangles: LIGHT_MAX_TRIANGLES } })
    expect(light).toBeNull()
  })

  it('не нужна, когда убрать нечего, а треугольников терпимо', async () => {
    const triangles = 190 ** 2 * 2
    const { light, report } = await processModel(maskOf(createNoise(190)))

    expect(triangles).toBeGreaterThan(LIGHT_MAX_TRIANGLES)
    expect(triangles).toBeLessThan(LIGHT_ACCEPTED_TRIANGLES)
    expect(report.light).toEqual({ status: 'not_needed' })
    expect(light).toBeNull()
  })

  it('не нужна, когда весит не меньше полной, а треугольников у полной терпимо', async () => {
    const triangles = 180 ** 2 * 2
    const { light, report } = await processModel(createMask({ cells: 180 }).build())

    expect(triangles).toBeGreaterThan(LIGHT_MAX_TRIANGLES)
    expect(triangles).toBeLessThan(LIGHT_ACCEPTED_TRIANGLES)
    expect(report.light).toEqual({ status: 'not_needed' })
    expect(light).toBeNull()
  })

  it('делается при том же числе треугольников, если весит меньше полной', async () => {
    const face = createFace({ cells: 265 })
    const { light, report } = await lightOf(maskOf(face))

    expect(face.indices.length / 3).toBeLessThan(LIGHT_ACCEPTED_TRIANGLES)
    expect(light.byteLength).toBeLessThan(report.sizeBytes)
  })

  it('уменьшает только большие текстуры, а отчёт считает уменьшенные в полной', async () => {
    const mask = createMask({})
    const sides = [512, LIGHT_TEXTURE_MAX_SIDE + 100, MODEL_TEXTURE_MAX_SIDE + 100]
    const [small, middle, large] = await Promise.all(
      sides.map(async (side) => mask.addTexture(await createPlainPng(side)))
    )
    mask.json.materials[0] = {
      ...texturedMaterial(small),
      emissiveTexture: { index: middle },
      occlusionTexture: { index: large },
    }
    const sidesOf = async (document: Document): Promise<number[]> => {
      const images = document.getRoot().listTextures()
      const sizes = await Promise.all(images.map(async (image) => (await sharp(image.getImage()!).metadata()).width))
      return sizes.sort((a, b) => a - b)
    }

    const source = mask.build()
    const { glb } = await processModel(source)
    const { report, document } = await lightOf(source)

    expect(await sidesOf(await readModel(glb))).toEqual([512, sides[1], MODEL_TEXTURE_MAX_SIDE])
    expect(await sidesOf(document)).toEqual([512, LIGHT_TEXTURE_MAX_SIDE, LIGHT_TEXTURE_MAX_SIDE])
    expect(report).toMatchObject({
      textures: { total: 3, resized: 1, maxSide: MODEL_TEXTURE_MAX_SIDE },
      light: { status: 'made', triangles: 32 },
    })
  })
})
