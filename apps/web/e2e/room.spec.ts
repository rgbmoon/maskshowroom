import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { contrastRatio, hexToOklch, oklchToHex } from '#src/utils/oklch'
import { createPalette } from '#src/utils/palette'

import { createGlb } from '../tests/fixtures/glb'
import { createFaceShape } from '../tests/fixtures/shapes'

import { installGlProbe, waitFrames } from './gl-probe'
import {
  createDarkMask,
  createLacquerMask,
  createMasks,
  createShellMask,
  createWhiteMask,
  maskButton,
  serveMasks,
  showMask,
} from './masks'
import type { Mask } from './masks'
import { capture } from './screen'
import type { Picture } from './screen'
import { changedArea } from './view-hands'

// Здесь важны цвет, тень и отражения, а не движение: фигура стоит, и снимки можно сравнивать. Живую проверяет motion.spec.ts
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** Показывает маску и ждёт кадра с ней: дальше страницу снимают. */
const show = async (page: Page, mask: Mask) => {
  await showMask(page, mask)
  await waitFrames(page, 2)
}

/** Точка снимка по долям ширины и высоты: каналы от 0 до 255. */
const pixelAt = ({ width, height, data }: Picture, x: number, y: number) => {
  const start = (Math.floor(y * height) * width + Math.floor(x * width)) * 4
  return [...data.subarray(start, start + 3)]
}

/** Щёки и подбородок ниже прорезей глаз: доли экрана 1440×900 на близком плане, когда внизу стоит ряд масок. */
const CHEEKS = { left: 0.529, right: 0.613, top: 0.312, bottom: 0.405 }

const cheeksOf = (picture: Picture): number[][] => {
  const colors: number[][] = []
  for (let y = CHEEKS.top; y < CHEEKS.bottom; y += 0.002) {
    for (let x = CHEEKS.left; x < CHEEKS.right; x += 0.002) colors.push(pixelAt(picture, x, y))
  }
  return colors
}

const toHex = (color: number[]) =>
  `#${color.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`

/** Средний цвет полосы: `left` и `width` — доли ширины, `top` — доля высоты. */
const averageColor = (picture: Picture, left: number, top: number, width: number): string => {
  const pixels = Array.from({ length: 200 }, (_, i) =>
    pixelAt(picture, left + (width * (i % 40)) / 40, top + Math.floor(i / 40) / picture.height)
  )
  return toHex([0, 1, 2].map((channel) => pixels.reduce((sum, pixel) => sum + pixel[channel], 0) / pixels.length))
}

/** Свободная стена слева от фигуры: туда не достают ни тень, ни край светового пятна, ни название на стене. */
const WALL = { x: 0.2, y: 0.7 }

const wallColor = async (page: Page) => toHex(pixelAt(await capture(page), WALL.x, WALL.y))

/** Стена того же тона, что у маски; под светом она чуть светлее. */
const expectTone = (actual: string, roomColor: string) => {
  const [wall, tone] = [hexToOklch(actual), hexToOklch(roomColor)]
  expect(wall.l - tone.l).toBeGreaterThan(-0.02)
  expect(wall.l - tone.l).toBeLessThan(0.07)
  expect(Math.abs(wall.c - tone.c)).toBeLessThan(0.025)
  expect(Math.abs(((wall.h - tone.h + 540) % 360) - 180)).toBeLessThan(8)
}

/** Яркость точек области от 0 до 1, где 1 — освещённая стена. */
const brightnessOf = (picture: Picture, area: { left: number; right: number; top: number; bottom: number }) => {
  const { width, height, data } = picture
  const brightness = (start: number) => data[start] + data[start + 1] + data[start + 2]
  const wall = brightness((Math.floor(WALL.y * height) * width + Math.floor(WALL.x * width)) * 4)

  const [left, right] = [Math.floor(area.left * width), Math.floor(area.right * width)]
  const [top, bottom] = [Math.floor(area.top * height), Math.floor(area.bottom * height)]
  const values = Array.from({ length: (right - left) * (bottom - top) }, (_, i) => {
    const [x, y] = [left + (i % (right - left)), top + Math.floor(i / (right - left))]
    return brightness((y * width + x) * 4) / wall
  })
  return { values, columns: right - left }
}

/** Размеры светлых островов, со всех сторон окружённых тенью. */
const lightIslands = ({ values, columns }: ReturnType<typeof brightnessOf>): number[] => {
  const rows = values.length / columns
  const isLit = values.map((value) => value > 0.75)
  const islands: number[] = []

  for (let start = 0; start < isLit.length; start++) {
    if (!isLit[start]) continue
    isLit[start] = false
    const queue = [start]
    let isEnclosed = true
    for (const index of queue) {
      const [x, y] = [index % columns, Math.floor(index / columns)]
      if (x === 0 || y === 0 || x === columns - 1 || y === rows - 1) {
        isEnclosed = false
        continue
      }
      for (const next of [index - 1, index + 1, index - columns, index + columns]) {
        if (!isLit[next]) continue
        isLit[next] = false
        queue.push(next)
      }
    }
    if (isEnclosed) islands.push(queue.length)
  }
  return islands
}

test('paints the room in the tone of the mask on the screen', async ({ page }) => {
  const [red, green, blue] = await createMasks(page)
  const { answers } = await serveMasks(page, [red, green, blue])
  await page.goto('/')

  for (const mask of [red, green]) {
    await show(page, mask)
    expectTone(await wallColor(page), mask.roomColor)
  }

  // Новая маска не загрузилась: на экране прежняя, и комната прежняя
  const before = await wallColor(page)
  answers.model = (route) => route.fulfill({ status: 500, body: '' })
  await maskButton(page, blue.title).click()
  await expect(page.getByRole('alert')).toContainText(`${blue.title} didn’t load`)
  await waitFrames(page, 2)
  expect(await wallColor(page)).toBe(before)
})

for (const mask of [createLacquerMask(), createShellMask()]) {
  test(`throws a sharp shadow with both eyes open on the wall: ${mask.title}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveMasks(page, [mask])
    await page.goto('/')
    await show(page, mask)

    // Свет слева и снизу: тень справа от маски и выше неё
    const area = brightnessOf(await capture(page), { left: 0.63, right: 0.99, top: 0.02, bottom: 0.6 })

    const shadow = area.values.filter((value) => value < 0.6).length / area.values.length
    expect(shadow).toBeGreaterThan(0.1)
    expect(shadow).toBeLessThan(0.6)
    const eyes = lightIslands(area).filter((size) => size > 100)
    expect(eyes).toHaveLength(2)
    // Чёткий край: точек между светом и тенью мало
    const edge = area.values.filter((value) => value > 0.6 && value < 0.8).length / area.values.length
    expect(edge).toBeLessThan(0.03)
  })
}

test('keeps the relief of a white mask', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const mask = createWhiteMask()
  // Вторая маска нужна ряду: с ним маска стоит там, где её щёки ждёт CHEEKS
  await serveMasks(page, [mask, createDarkMask()])
  await page.goto('/')
  await show(page, mask)

  const levels = cheeksOf(await capture(page)).map((color) => Math.min(...color))
  levels.sort((a, b) => a - b)

  const white = levels.filter((level) => level === 255).length / levels.length
  const at = (share: number) => levels[Math.floor(share * levels.length)]
  expect(white).toBeLessThan(0.02)
  expect(at(0.5) - at(0.02)).toBeGreaterThan(10)
})

test('keeps the color of a bright mask under the light of the room and clips no channel', async ({ page }) => {
  const toByte = (value: number) => Math.round(255 * (1.055 * value ** (1 / 2.4) - 0.055))
  const masks = Object.entries({
    Orange: [0.9, 0.25, 0.05],
    Yellow: [0.9, 0.6, 0.08],
    Red: [0.75, 0.04, 0.04],
    Blue: [0.05, 0.15, 0.7],
    Green: [0.05, 0.45, 0.1],
  }).map(([title, [r, g, b]], index) => {
    const material = hexToOklch(toHex([r, g, b].map(toByte)))
    const mask: Mask = {
      ...createLacquerMask(oklchToHex({ l: 0.72, c: 0.11, h: material.h })),
      id: `${'abcde'[index].repeat(8)}-1111-4111-8111-111111111111`,
      title,
      glb: createGlb({ size: [0.2, 0.24, 0.1], shape: createFaceShape(), baseColor: [r, g, b], roughness: 0.45 }),
    }
    return { mask, material }
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await serveMasks(
    page,
    masks.map(({ mask }) => mask)
  )
  await page.goto('/')

  for (const { mask, material } of masks) {
    await show(page, mask)
    const colors = cheeksOf(await capture(page))
    const tones = colors.map((color) => hexToOklch(toHex(color)))
    const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
    const shift = middle(tones.map(({ h }) => ((h - material.h + 540) % 360) - 180))

    expect(Math.abs(shift), mask.title).toBeLessThan(6)
    expect(middle(tones.map(({ c }) => c)) / material.c, mask.title).toBeGreaterThan(0.85)
    expect(Math.max(...colors.flat()), mask.title).toBeLessThan(255)
  }
})

test('leaves the colors of a dark mask as they are without the tone mapping', async ({ page, context }) => {
  const mask = createDarkMask()
  await serveMasks(page, [mask])
  await page.goto('/')
  await show(page, mask)

  // Вторая страница рисует то же самое, но тональная кривая в её шейдерах возвращает цвет без изменений
  const plain = await context.newPage()
  await plain.addInitScript(() => {
    const { prototype } = WebGL2RenderingContext
    const shaderSource = Reflect.get<WebGL2RenderingContext, 'shaderSource'>(prototype, 'shaderSource')
    prototype.shaderSource = function (shader, source) {
      const replaced = source.replace(/return \w+ToneMapping\( color \);/, 'return color;')
      if (replaced !== source) document.documentElement.dataset.plain = 'true'
      shaderSource.call(this, shader, replaced)
    }
  })
  await serveMasks(plain, [mask])
  await plain.goto('/')
  await show(plain, mask)
  await expect(plain.locator('html')).toHaveAttribute('data-plain', 'true')

  expect(changedArea(await capture(plain), await capture(page), 2).share).toBe(0)
})

test('keeps the text readable on the brightest spot of a dark wall', async ({ page }) => {
  // Самая светлая из тёмных стен и тон, у которого контраст с белым наименьший
  const mask = createLacquerMask(oklchToHex({ l: 0.5, c: 0.135, h: 150 }))
  await serveMasks(page, [mask])
  await page.goto('/')

  // На телефоне ниже `free` начинается рукав фигуры
  for (const { width, height, free } of [
    { width: 390, height: 844, free: 0.6 },
    { width: 1440, height: 900, free: 1 },
  ]) {
    await page.setViewportSize({ width, height })
    await show(page, mask)
    const picture = await capture(page)
    // Слева от маски, где лампа ближе всего, у самого края: дальше стоят буквы названия, а они светлее стены намеренно.
    // Среднее по пятну убирает шум
    const spots = Array.from({ length: 20 }, (_, i) => averageColor(picture, 0.002, (i / 20) * free + 0.01, 0.01))
    const { text } = createPalette(mask.roomColor)
    for (const spot of spots) expect(contrastRatio(text, spot)).toBeGreaterThanOrEqual(4.5)
  }
})

test('reflects the softboxes in the lacquer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const mask = createLacquerMask()
  await serveMasks(page, [mask])
  await page.goto('/')
  await show(page, mask)

  // Лоб: сам лак чёрный, всё светлое на нём — отражения. Лампа бликует ниже, у носа
  const { values, columns } = brightnessOf(await capture(page), { left: 0.525, right: 0.625, top: 0.24, bottom: 0.27 })
  const byColumn = Array.from({ length: columns }, (_, x) => {
    const column = values.filter((_, i) => i % columns === x)
    return column.reduce((sum, value) => sum + value, 0) / column.length
  })
  const peak = Math.max(...byColumn)
  const around = [...byColumn].sort((a, b) => a - b)[Math.floor(columns / 2)]

  // Длинный софтбокс слева — вертикальная полоса на левой половине лба
  expect(peak).toBeGreaterThan(3 * around)
  expect(byColumn.indexOf(peak)).toBeLessThan(columns / 2)
})

test('brings the room, the shadow and the reflections back after a lost context', async ({ page }) => {
  const mask = createLacquerMask()
  await serveMasks(page, [mask])
  await installGlProbe(page)
  await page.goto('/')
  await show(page, mask)
  const before = await capture(page)

  await page.evaluate(() => window.glProbe.loseContext())
  await expect.poll(async () => changedArea(before, await capture(page)).share).toBeGreaterThan(0.5)
  await page.evaluate(() => window.glProbe.restoreContext())

  await expect.poll(async () => changedArea(before, await capture(page)).share).toBeLessThan(0.0005)
})
