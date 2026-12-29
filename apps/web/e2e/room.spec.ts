import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { contrastRatio, hexToOklch, oklchToHex } from '#src/utils/oklch'
import { createPalette } from '#src/utils/palette'

import { installGlProbe, waitFrames } from './gl-probe'
import { createDarkMask, createLacquerMask, createMasks, createShellMask, createWhiteMask, serveMasks } from './masks'
import type { Mask } from './masks'
import { capture } from './screen'
import type { Picture } from './screen'

const button = (page: Page, title: string) => page.getByRole('button', { name: title, exact: true })

const show = async (page: Page, { title }: Mask) => {
  await button(page, title).click()
  await expect(button(page, title)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status')).toHaveText('The mask is ready.')
  await waitFrames(page, 2)
}

/** Точка снимка по долям ширины и высоты: каналы от 0 до 255. */
const pixelAt = ({ width, height, data }: Picture, x: number, y: number) => {
  const start = (Math.floor(y * height) * width + Math.floor(x * width)) * 4
  return [...data.subarray(start, start + 3)]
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

/** Стена под маской: туда не достают ни тень, ни край светового пятна. */
const wallColor = async (page: Page) => toHex(pixelAt(await capture(page), 0.5, 0.9))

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
  const wall = brightness((Math.floor(0.9 * height) * width + Math.floor(0.5 * width)) * 4)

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
  await button(page, blue.title).click()
  await expect(page.getByRole('alert')).toContainText('Could not load the mask.')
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
  await serveMasks(page, [mask])
  await page.goto('/')
  await show(page, mask)

  // Нос и щёки, ниже прорезей глаз
  const picture = await capture(page)
  const levels: number[] = []
  for (let y = 0.37; y < 0.48; y += 0.001) {
    for (let x = 0.44; x < 0.55; x += 0.001) levels.push(Math.min(...pixelAt(picture, x, y)))
  }
  levels.sort((a, b) => a - b)

  const white = levels.filter((level) => level === 255).length / levels.length
  const at = (share: number) => levels[Math.floor(share * levels.length)]
  expect(white).toBeLessThan(0.02)
  expect(at(0.5) - at(0.02)).toBeGreaterThan(10)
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

  expect(changedShare(await capture(plain), await capture(page), 2)).toBe(0)
})

test('keeps the text readable on the brightest spot of a dark wall', async ({ page }) => {
  // Самая светлая из тёмных стен и тон, у которого контраст с белым наименьший
  const mask = createLacquerMask(oklchToHex({ l: 0.5, c: 0.135, h: 150 }))
  await serveMasks(page, [mask])
  await page.goto('/')

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await show(page, mask)
    const picture = await capture(page)
    // Слева от маски, где лампа ближе всего; среднее по пятну убирает шум
    const spots = Array.from({ length: 20 }, (_, i) => averageColor(picture, 0.02, i / 20 + 0.01, 0.12))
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
  const { values, columns } = brightnessOf(await capture(page), { left: 0.45, right: 0.55, top: 0.24, bottom: 0.27 })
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
  await expect.poll(async () => changedShare(before, await capture(page))).toBeGreaterThan(0.5)
  await page.evaluate(() => window.glProbe.restoreContext())

  await expect.poll(async () => changedShare(before, await capture(page))).toBeLessThan(0.0005)
})

/** Доля точек, у которых хотя бы один канал изменился больше чем на `tolerance`. */
const changedShare = (before: Picture, after: Picture, tolerance = 4): number => {
  let changed = 0
  for (let i = 0; i < before.data.length; i += 4) {
    if ([0, 1, 2].some((channel) => Math.abs(before.data[i + channel] - after.data[i + channel]) > tolerance))
      changed += 1
  }
  return changed / (before.data.length / 4)
}
