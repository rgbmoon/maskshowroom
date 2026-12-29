import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { createPalette } from '#src/utils/palette'

import {
  createMasks,
  expectMaskReady,
  fulfillModel,
  holdModels,
  maskButton,
  maskHeading,
  serveMasks,
  showMask,
} from './masks'
import type { Mask } from './masks'
import { drawPictures } from './pictures'
import { decodePng, findColor } from './screen'

const row = (page: Page) => page.getByRole('navigation', { name: 'Masks' })
const allMasks = (page: Page) => page.getByRole('link', { name: 'All masks' })
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Try again' })
const pathOf = ({ id }: Mask) => `/masks/${id}`

const toRgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`

/** Страница покрашена под эту маску: подпись на стене и плашка «назад». */
const expectColorsOf = async (page: Page, { roomColor }: Mask) => {
  const { text, ink } = createPalette(roomColor)
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('color', toRgb(text))
  await expect(allMasks(page)).toHaveCSS('background-color', toRgb(ink))
}

/** Маска, на которой в ряду стоит отметка. */
const expectCurrent = async (page: Page, { title }: Mask) => {
  await expect(row(page).locator('[aria-current]')).toHaveCount(1)
  await expect(maskButton(page, title)).toHaveAttribute('aria-current', 'true')
}

test('goes from the list to a mask, to another one and back to the same tile', async ({ page }) => {
  const [red, green, blue] = await createMasks(page)
  await serveMasks(page, [red, green, blue])
  await page.goto('/')

  await showMask(page, red)
  await expect(page).toHaveURL(pathOf(red))
  await expect(page).toHaveTitle('Red · Mask showroom')
  await expect(maskHeading(page, red.title)).toBeFocused()
  await expectColorsOf(page, red)
  await expectCurrent(page, red)
  const canvas = await page.locator('canvas').elementHandle()

  await showMask(page, green)
  await expect(page).toHaveURL(pathOf(green))
  await expect(page).toHaveTitle('Green · Mask showroom')
  await expectColorsOf(page, green)
  await expectCurrent(page, green)

  // Смена маски заменила запись в истории: до списка один шаг
  await page.goBack()
  await expect(page).toHaveURL('/')
  await expect(maskButton(page, red.title)).toBeFocused()
  await expect(page.locator('canvas')).toBeHidden()

  // Тот же канвас, и прежней маски на нём уже нет
  await page.addStyleTag({ content: '#stage { display: block !important }' })
  await expect.poll(() => findColor(page, green.color)).toBeNull()
  await showMask(page, blue)
  await expect(page.locator('canvas')).toHaveCount(1)
  expect(await page.locator('canvas').evaluate((node, first) => node === first, canvas)).toBe(true)
})

test('opens by its address, survives a reload and leads to the list', async ({ page }) => {
  const [red, green] = await createMasks(page)
  await serveMasks(page, [red, green])

  await page.goto(pathOf(green))
  await expectMaskReady(page)
  await expect(maskHeading(page, green.title)).toBeVisible()
  await page.reload()
  await expectMaskReady(page)
  await expectCurrent(page, green)

  // В истории списка нет: ссылка открывает его сама
  await allMasks(page).click()
  await expect(page).toHaveURL('/')
  await expect(maskButton(page, green.title)).toBeFocused()
})

test('goes back to the list by the link and by Escape without leaving extra history', async ({ page }) => {
  const [red, green] = await createMasks(page)
  await serveMasks(page, [red, green])
  await page.goto('/terms')
  await page.getByRole('link', { name: 'All masks' }).click()

  for (const leave of [() => allMasks(page).click(), () => page.keyboard.press('Escape')]) {
    await showMask(page, red)
    await leave()
    await expect(page).toHaveURL('/')
    await expect(maskButton(page, red.title)).toBeFocused()
  }

  await page.goBack()
  await expect(page).toHaveURL('/terms')
})

test('moves along the row with the keyboard', async ({ page }) => {
  const masks = await createMasks(page)
  const [red, green, blue] = masks
  const { requests } = await serveMasks(page, masks)
  await page.goto('/')
  await showMask(page, green)

  // После заголовка сцена, за ней ряд — одна остановка: на выбранной маске, следующая уже «назад»
  await page.keyboard.press('Tab')
  await expect(page.getByRole('group', { name: 'Figure wearing Green' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(maskButton(page, green.title)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(allMasks(page)).toBeFocused()
  await page.keyboard.press('Shift+Tab')

  for (const [key, mask] of [
    ['ArrowRight', blue],
    ['ArrowRight', blue],
    ['ArrowLeft', green],
    ['Home', red],
    ['ArrowLeft', red],
    ['End', blue],
  ] as const) {
    await page.keyboard.press(key)
    await expect(maskButton(page, mask.title)).toBeFocused()
  }
  // Стрелки двигают только фокус
  await expect(page).toHaveURL(pathOf(green))
  expect(requests.showrooms).toEqual([green.title])

  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(pathOf(blue))
  await expect(page.getByRole('status')).toHaveText('Blue is ready.')
  await expect(maskButton(page, blue.title)).toBeFocused()
})

test('shows the wall of the mask and the percents while it loads', async ({ page }) => {
  const [red, green] = await drawPictures(page, await createMasks(page))
  await serveMasks(page, [red, green])
  await holdModels(page, 0.42)

  await page.goto(pathOf(red))

  await expect(page.getByText('Loading 42%')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Loading Red')
  await expectColorsOf(page, red)
  await expect(page.locator(`img[src="${red.previewUrl}"]`)).toBeVisible()
  // Канвас с нейтральной комнатой закрыт стеной
  await expect(page.locator('canvas')).toHaveCount(1)
  const { data } = await decodePng(page, await page.screenshot({ clip: { x: 1270, y: 5, width: 1, height: 1 } }))
  expect(`rgb(${data.subarray(0, 3).join(', ')})`).toBe(toRgb(createPalette(red.roomColor).lit))
})

test('keeps the last mask on while the next one loads and when it fails', async ({ page }) => {
  const [red, green, blue] = await createMasks(page)
  const { answers } = await serveMasks(page, [red, green, blue])
  await page.goto('/')
  await showMask(page, red)

  let refuse = () => {}
  const gate = new Promise<void>((resolve) => {
    refuse = resolve
  })
  answers.model = async (route) => {
    await gate
    await route.fulfill({ status: 500, body: '' })
  }
  await maskButton(page, green.title).click()

  // Выбрана уже новая, а на сцене и в красках прежняя
  await expect(page.getByRole('status')).toHaveText('Loading Green')
  await expect(page).toHaveURL(pathOf(green))
  await expectCurrent(page, green)
  await expect(maskHeading(page, red.title)).toBeVisible()
  await expectColorsOf(page, red)
  expect(await findColor(page, red.color)).not.toBeNull()

  refuse()
  await expect(page.getByRole('alert')).toContainText('Green didn’t load')
  await expect(page.getByRole('alert')).toContainText('The last mask stays on.')
  await expect(page).toHaveURL(pathOf(red))
  await expectCurrent(page, red)
  expect(await findColor(page, red.color)).not.toBeNull()

  // Та же маска в ряду и кнопка повтора делают одно и то же, даже когда снова не выходит
  await maskButton(page, green.title).click()
  await expect(page.getByRole('alert')).toContainText('Green didn’t load')
  await expect(page).toHaveURL(pathOf(red))

  answers.model = fulfillModel
  await tryAgain(page).click()
  await expect(maskHeading(page, green.title)).toBeFocused()
  await expect(page.getByRole('alert')).toBeHidden()
  await expect(page).toHaveURL(pathOf(green))
  await expect(page.getByRole('status')).toHaveText('Green is ready.')

  await page.goBack()
  await expect(page).toHaveURL('/')
})

test('returns to the mask on the stage without loading it again', async ({ page }) => {
  const [red, green] = await createMasks(page)
  const { requests, answers } = await serveMasks(page, [red, green])
  await page.goto('/')
  await showMask(page, red)

  answers.model = () => new Promise(() => {})
  await maskButton(page, green.title).click()
  await expect(page.getByRole('status')).toHaveText('Loading Green')
  await maskButton(page, red.title).click()

  await expect(page.getByRole('status')).toHaveText('Red is ready.')
  await expect(page).toHaveURL(pathOf(red))
  expect(requests.showrooms.filter((title) => title === red.title)).toHaveLength(1)
})

test('recovers when the first mask does not load', async ({ page }) => {
  const [red, green] = await createMasks(page)
  const { answers } = await serveMasks(page, [red, green])
  answers.model = (route) => route.fulfill({ status: 500, body: '' })
  await page.goto(pathOf(red))

  await expect(page.getByRole('alert')).toContainText('Red didn’t load')
  await expect(page.getByRole('alert')).not.toContainText('The last mask')
  await expect(page).toHaveURL(pathOf(red))
  await expectColorsOf(page, red)

  answers.model = fulfillModel
  await tryAgain(page).click()
  await expect(page.getByRole('status')).toHaveText('Red is ready.')
  await expect(page.getByRole('alert')).toBeHidden()
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
})

test('recovers when the list does not load on the page of a mask', async ({ page }) => {
  const [red, green] = await createMasks(page)
  const { answers } = await serveMasks(page, [red, green])
  const fulfillList = answers.list
  answers.list = (route) => route.fulfill({ status: 500, body: '' })
  await page.goto(pathOf(red))

  await expect(page.getByRole('alert')).toContainText('The masks didn’t load')

  answers.list = fulfillList
  await tryAgain(page).click()
  await expect(page.getByRole('status')).toHaveText('Red is ready.')
  await expect(page.getByRole('alert')).toBeHidden()
})

test('shows the photos when there is no WebGL', async ({ page }) => {
  const [first, second, blue] = await createMasks(page)
  const [red, green] = await drawPictures(page, [first, second])
  await serveMasks(page, [red, green, blue])
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto(pathOf(red))

  for (const mask of [red, green]) {
    await maskButton(page, mask.title).click()
    await expect(page.getByRole('status')).toHaveText('3D is off in this browser. Showing a photo.')
    await expect(page.locator(`img[src="${mask.previewUrl}"]`)).toBeVisible()
    await expect(maskHeading(page, mask.title)).toBeVisible()
    await expectColorsOf(page, mask)
  }

  // Снимка нет: о нём и не говорим
  await maskButton(page, blue.title).click()
  await expect(page.getByRole('status')).toHaveText('3D is off in this browser.')
})

test('has no row for the only mask', async ({ page }) => {
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  await page.goto(pathOf(red))

  await expectMaskReady(page)
  await expect(row(page)).toHaveCount(0)
  await expect(allMasks(page)).toBeVisible()
})

test('keeps the chosen mask in the middle of a long row', async ({ page }) => {
  const [red] = await createMasks(page)
  const masks = Array.from({ length: 30 }, (_, i) => ({
    ...red,
    id: `${String(10_000_000 + i)}-1111-4111-8111-111111111111`,
    title: `Mask ${i + 1}`,
  }))
  await serveMasks(page, masks)
  /** Сколько от середины ячейки до середины ряда, в долях ячейки. */
  const offset = async (title: string) => {
    const [cell, frame] = [(await maskButton(page, title).boundingBox())!, (await row(page).boundingBox())!]
    return page.viewportSize()!.height < 500
      ? (cell.y + cell.height / 2 - frame.y - frame.height / 2) / cell.height
      : (cell.x + cell.width / 2 - frame.x - frame.width / 2) / cell.width
  }

  await page.goto(pathOf(masks[14]))
  await expectMaskReady(page)
  expect(Math.abs(await offset('Mask 15'))).toBeLessThan(0.1)

  await showMask(page, masks[16])
  await expect.poll(async () => Math.abs(await offset('Mask 17'))).toBeLessThan(0.1)

  // Поворот экрана: ряд становится столбиком
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(async () => Math.abs(await offset('Mask 17'))).toBeLessThan(0.1)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect.poll(async () => Math.abs(await offset('Mask 17'))).toBeLessThan(0.1)

  // Край растворяется только там, где есть ещё маски
  await expect(row(page)).toHaveAttribute('data-more-before')
  await expect(row(page)).toHaveAttribute('data-more-after')
  await maskButton(page, 'Mask 17').focus()
  await page.keyboard.press('Home')
  await expect(row(page)).not.toHaveAttribute('data-more-before')
  await page.keyboard.press('End')
  await expect(row(page)).not.toHaveAttribute('data-more-after')
})
