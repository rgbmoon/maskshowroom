import type { GLTF } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'

import { linearToOklab, oklabToOklch, oklchToHex, srgbToLinear } from '#src/models/processing/color'
import { processModel } from '#src/models/processing/process-model'
import { limitRoomColor, pickRoomColor } from '#src/models/processing/room-color'
import type { ColorSample, Oklch, Triple } from '#src/models/processing/types'
import { roomColorSchema } from '@maskshowroom/contracts/models'

import { createPng } from '../../fixtures/images'
import type { Color } from '../../fixtures/images'
import { createMask, texturedMaterial } from '../../fixtures/masks'
import type { MaskPart } from '../../fixtures/masks'

const linear = (color: Color): Triple => {
  const [r, g, b] = color.map((value) => srgbToLinear(value / 255))
  return [r, g, b]
}

const parse = (hex: string): Oklch =>
  oklabToOklch(linearToOklab(linear([1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)))))

const hueGap = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

const painted = (color: Color, part: MaskPart = {}): MaskPart => {
  const material: GLTF.IMaterial = { pbrMetallicRoughness: { baseColorFactor: [...linear(color), 1] } }
  return { material, ...part }
}

const colorOf = async (...parts: MaskPart[]): Promise<string> =>
  (await processModel(createMask(...parts).build())).roomColor

const RED = [170, 40, 35]
const BLUE = [40, 70, 190]
const GREEN = [40, 150, 60]
const RED_HUE = oklabToOklch(linearToOklab(linear(RED))).h
const BLUE_HUE = oklabToOklch(linearToOklab(linear(BLUE))).h

/** Правила дизайна, которым отвечает любой цвет. Запас — на округление до восьми бит. */
const expectAllowed = (hex: string): void => {
  expect(roomColorSchema.safeParse(hex).success).toBe(true)
  const { l, c } = parse(hex)
  expect(c).toBeLessThanOrEqual(0.135 + 0.004)
  expect(l).toBeGreaterThanOrEqual(0.45 - 0.004)
  expect(l).toBeLessThanOrEqual(0.78 + 0.004)
  expect(l <= 0.51 + 0.004 || l >= 0.62 - 0.004).toBe(true)
}

describe('цвет комнаты: маска', () => {
  it('одноцветная даёт свой тон', async () => {
    const hex = await colorOf(painted(RED))

    expectAllowed(hex)
    expect(hueGap(parse(hex).h, RED_HUE)).toBeLessThan(4)
  })

  it('почти серая даёт почти серый', async () => {
    const hex = await colorOf(painted([120, 118, 116]))

    expectAllowed(hex)
    expect(parse(hex).c).toBeCloseTo(0.012, 2)
  })

  it('тёмная с ярким узором даёт цвет узора, а не серое среднее', async () => {
    const mask = createMask()
    const pattern = await createPng({ width: 64, pixel: (x) => (x % 8 === 0 ? [220, 40, 30] : [22, 22, 24]) })
    mask.json.materials[0] = texturedMaterial(mask.addTexture(pattern))
    const { roomColor } = await processModel(mask.build())

    expectAllowed(roomColor)
    expect(parse(roomColor).c).toBeGreaterThan(0.1)
    expect(hueGap(parse(roomColor).h, RED_HUE)).toBeLessThan(10)
  })

  it('тёмная глянцевая светлеет до разрешённого, но остаётся тёмной', async () => {
    const material = { pbrMetallicRoughness: { baseColorFactor: [...linear([18, 17, 17]), 1], roughnessFactor: 0.1 } }
    const hex = await colorOf({ material })

    expectAllowed(hex)
    expect(parse(hex).l).toBeCloseTo(0.45, 1)
    expect(parse(hex).c).toBeLessThan(0.02)
  })

  it('из двух цветов побеждает тот, что занимает больше площади с учётом масштаба узла', async () => {
    const mask = createMask(painted(RED, { size: 2 }), painted(BLUE, { offset: 5 }))
    expect(hueGap(parse((await processModel(mask.build())).roomColor).h, RED_HUE)).toBeLessThan(10)

    mask.json.nodes[1].scale = [4, 4, 4]
    expect(hueGap(parse((await processModel(mask.build())).roomColor).h, BLUE_HUE)).toBeLessThan(10)
  })

  it('учитывает цвета вершин и множитель материала', async () => {
    const byVertex = await colorOf({ vertexColor: () => linear(BLUE) })
    expect(hueGap(parse(byVertex).h, BLUE_HUE)).toBeLessThan(5)

    const mask = createMask()
    const white = mask.addTexture(await createPng({ pixel: () => [255, 255, 255] }))
    mask.json.materials[0] = {
      pbrMetallicRoughness: { baseColorTexture: { index: white }, baseColorFactor: [...linear(BLUE), 1] },
    }
    expect(hueGap(parse((await processModel(mask.build())).roomColor).h, BLUE_HUE)).toBeLessThan(5)
  })
})

describe('цвет комнаты: неверные числа', () => {
  const NEUTRAL = pickRoomColor([])

  it('пропускает вершину с нечисловым цветом', async () => {
    const vertexColor = (i: number): Triple => (i === 3 ? [NaN, 0, 0] : i === 9 ? [0, Infinity, 0] : linear(BLUE))
    const mask = createMask({ vertexColor })
    const byVertex = (await processModel(mask.build())).roomColor

    const white = mask.addTexture(await createPng({ pixel: () => [255, 255, 255] }))
    mask.json.materials[0] = texturedMaterial(white)
    const byTexture = (await processModel(mask.build())).roomColor

    for (const hex of [byVertex, byTexture]) {
      expectAllowed(hex)
      expect(hueGap(parse(hex).h, BLUE_HUE)).toBeLessThan(5)
    }
  })

  it('без единого верного цвета берёт нейтральный', async () => {
    expectAllowed(NEUTRAL)
    expect(parse(NEUTRAL).c).toBeLessThan(0.02)
    expect(await colorOf({ vertexColor: () => [NaN, NaN, NaN] })).toBe(NEUTRAL)
  })

  it.each([
    [1e300, 0, 0],
    [-3, 0.5, 0.5],
    [1e300, 1e300, 1e300],
  ])('множитель %d, %d, %d не ломает цвет', async (...factor) => {
    const material = { pbrMetallicRoughness: { baseColorFactor: [...factor, 1] } }

    expectAllowed(await colorOf({ material }))
    expectAllowed(await colorOf({ material, vertexColor: () => [1e30, 1, 1] }))
  })

  it('принимает нормали с NaN: их пишут у вырожденных треугольников', async () => {
    const mask = createMask(painted(RED))
    mask.json.meshes[0].primitives[0].attributes.NORMAL = mask.addAccessor(new Float32Array(75).fill(NaN), 'VEC3')

    expect(await processModel(mask.build())).toMatchObject({ roomColor: await colorOf(painted(RED)) })
  })
})

describe('цвет комнаты: правило', () => {
  it('любой цвет приводит к разрешённому', () => {
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) expectAllowed(pickRoomColor([{ color: linear([r, g, b]), weight: 1 }]))
      }
    }
  })

  it.each([
    [0.2, 0.45],
    [0.5, 0.5],
    [0.56, 0.51],
    [0.6, 0.62],
    [0.7, 0.7],
    [0.95, 0.78],
  ])('светлота %d становится %d', (l, expected) => {
    expect(limitRoomColor({ l, c: 0.05, h: 30 }).l).toBeCloseTo(expected, 6)
  })

  it('цвет вне sRGB теряет насыщенность, а не тон и светлоту', () => {
    const { l, h } = parse(oklchToHex(limitRoomColor({ l: 0.5, c: 0.135, h: 195 })))

    expect(l).toBeCloseTo(0.5, 2)
    expect(hueGap(h, 195)).toBeLessThan(2)
  })

  it('не смешивает два ярких цвета в третий', () => {
    const samples: ColorSample[] = [
      { color: linear(RED), weight: 5 },
      { color: linear(GREEN), weight: 4 },
    ]

    expect(hueGap(parse(pickRoomColor(samples)).h, RED_HUE)).toBeLessThan(5)
  })

  it('несколько ярких точек не красят серую маску', () => {
    const samples: ColorSample[] = [
      { color: linear([90, 90, 90]), weight: 99 },
      { color: linear(RED), weight: 1 },
    ]

    expect(parse(pickRoomColor(samples)).c).toBeLessThan(0.02)
  })
})
