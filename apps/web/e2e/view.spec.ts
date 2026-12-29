import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { AdminApi } from './admin-api'
import { titleInput } from './admin-page'
import { drawCalls, installGlProbe, waitFrames } from './gl-probe'
import { FIGURE_FILE, createMasks, refuse, serveMasks, showMask } from './masks'
import type { Mask } from './masks'
import { createFingers, drag, settledArea, throwBy } from './view-hands'

const DESKTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }

/** Высота кадра на близком плане и маски в нём, метры. */
const CLOSE_HEIGHT = 0.76

/**
 * Камеру проверяем без фигуры: живая голова сама поворачивает маску к курсору и дышит, и по маске уже не видно, куда
 * привела камера. Пружины и инерция камеры при этом настоящие. С фигурой маска стоит там же, это проверяет
 * figure.spec.ts.
 */
const removeFigure = (page: Page) => page.route(FIGURE_FILE, refuse)

/** Красная коробка 0,26 × 0,208 × 0,104 м: по ширине силуэта виден поворот, по высоте — масштаб. */
const openRed = async (
  page: Page,
  size: { width: number; height: number },
  { hasFigure = false } = {}
): Promise<Mask> => {
  if (!hasFigure) await removeFigure(page)
  const [red, green] = await createMasks(page)
  await serveMasks(page, [red, green])
  await installGlProbe(page)
  await page.setViewportSize(size)
  await page.goto('/')
  await showMask(page, red)
  return red
}

const heightOf = ({ top, bottom }: { top: number; bottom: number }) => bottom - top
const widthOf = ({ left, right }: { left: number; right: number }) => right - left

test('turns the mask with the mouse by half a turn per the height of the screen', async ({ page }) => {
  const red = await openRed(page, DESKTOP)
  const start = await settledArea(page, red.color)

  // Со стартового поворота -0,34 до четверти оборота: коробка видна сбоку
  const quarter = ((Math.PI / 2 - 0.34) / Math.PI) * DESKTOP.height
  await drag(page, [900, 700], [900 - quarter, 700])
  const side = await settledArea(page, red.color)
  expect(widthOf(side) / widthOf(start)).toBeLessThan(0.5)
  expect(heightOf(side)).toBeCloseTo(heightOf(start), 1)

  await drag(page, [500, 700], [500 + quarter, 700])
  const back = await settledArea(page, red.color)
  expect(back.left).toBeCloseTo(start.left, 2)
  expect(back.right).toBeCloseTo(start.right, 2)
})

test('zooms with the wheel, does not stop between the plans and shows the floor', async ({ page }) => {
  const red = await openRed(page, DESKTOP)
  const close = await settledArea(page, red.color)
  await page.mouse.move(720, 700)

  await page.mouse.wheel(0, -100)
  await page.mouse.wheel(0, -100)
  const near = await settledArea(page, red.color)
  expect(heightOf(near) / heightOf(close)).toBeGreaterThan(1.4)
  expect(heightOf(near) / heightOf(close)).toBeLessThan(1.6)

  // Дальше близкого плана одного щелчка колеса хватает до общего
  await page.mouse.wheel(0, 200)
  await page.mouse.wheel(0, 100)
  const full = await settledArea(page, red.color)
  expect(heightOf(full) / heightOf(close)).toBeCloseTo(CLOSE_HEIGHT / 1.92, 1)
  expect(full.top).toBeLessThan(0.25)
})

test('keeps the mask in the frame at any turn on the close plan', async ({ page }) => {
  // Двадцать четыре снимка с программной отрисовкой
  test.setTimeout(120_000)
  const red = await openRed(page, DESKTOP)

  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size)
    await waitFrames(page, 2)
    const step = Math.min(size.width, size.height) / 6
    for (let i = 0; i < 12; i++) {
      await drag(page, [size.width / 2, size.height * 0.8], [size.width / 2 + step, size.height * 0.8])
      const area = await settledArea(page, red.color)
      expect(area.left).toBeGreaterThan(0.02)
      expect(area.right).toBeLessThan(0.98)
      expect(area.top).toBeGreaterThan(0.02)
      expect(area.bottom).toBeLessThan(0.98)
    }
  }
})

test('goes closer and back with a double click', async ({ page }) => {
  const red = await openRed(page, DESKTOP)
  const close = await settledArea(page, red.color)

  await page.mouse.dblclick(720, 700)
  const detail = await settledArea(page, red.color)
  expect(heightOf(detail) / heightOf(close)).toBeCloseTo((0.76 / 0.34) ** 0.8, 0)
  expect(heightOf(detail)).toBeGreaterThan(1.7 * heightOf(close))

  await page.mouse.dblclick(720, 700)
  expect(heightOf(await settledArea(page, red.color))).toBeCloseTo(heightOf(close), 2)
})

test('glides after a throw and then draws nothing', async ({ page }) => {
  const red = await openRed(page, DESKTOP)
  const start = await settledArea(page, red.color)

  // Сам сдвиг — 12 градусов, ещё около 50 добавляет инерция
  await throwBy(page, [900, 700], -60)
  const stopped = await settledArea(page, red.color)
  expect(widthOf(stopped) / widthOf(start)).toBeLessThan(0.7)

  const draws = await drawCalls(page)
  await waitFrames(page, 60)
  expect(await drawCalls(page)).toBe(draws)
  expect(await settledArea(page, red.color)).toEqual(stopped)
})

test('leaves only the turn and the zoom with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const red = await openRed(page, DESKTOP, { hasFigure: true })
  const close = await settledArea(page, red.color)

  // Бросок поворачивает только на путь мыши
  await throwBy(page, [900, 700], -60)
  await waitFrames(page, 3)
  const turned = await drawCalls(page)
  await waitFrames(page, 20)
  expect(await drawCalls(page)).toBe(turned)
  const ratio = widthOf(await settledArea(page, red.color)) / widthOf(close)
  expect(ratio).toBeLessThan(0.99)
  expect(ratio).toBeGreaterThan(0.85)

  await page.mouse.move(720, 700)
  await page.mouse.wheel(0, -100)
  await waitFrames(page, 2)
  const zoomed = await drawCalls(page)
  await waitFrames(page, 20)
  expect(await drawCalls(page)).toBe(zoomed)
  expect(heightOf(await settledArea(page, red.color))).toBeGreaterThan(1.1 * heightOf(close))
})

test('does not touch the form next to the stage in the admin panel', async ({ page }) => {
  const [red] = await createMasks(page)
  const api = new AdminApi()
  api.isSignedIn = true
  await api.install(page)
  await removeFigure(page)
  await installGlProbe(page)
  api.add(red)
  await page.setViewportSize({ width: 1200, height: 420 })
  await page.goto('/admin')
  await page.getByRole('link', { name: red.title, exact: true }).click()
  await expect(titleInput(page)).toHaveValue(red.title)
  await expect.poll(() => settledArea(page, red.color).catch(() => null)).not.toBeNull()
  const start = await settledArea(page, red.color)

  // Колесо над формой прокручивает её, а не приближает маску
  const form = (await page.getByRole('form').boundingBox())!
  await page.mouse.move(form.x + form.width / 2, form.y + 100)
  await page.mouse.wheel(0, 200)
  await expect
    .poll(() => page.getByRole('form').evaluate((node) => Math.max(...[...node.children].map((it) => it.scrollTop))))
    .toBeGreaterThan(0)
  expect(await settledArea(page, red.color)).toEqual(start)

  await drag(page, [300, 350], [500, 350])
  expect(widthOf(await settledArea(page, red.color))).not.toBeCloseTo(widthOf(start), 2)
  await page.mouse.move(300, 350)
  await page.mouse.wheel(0, -100)
  expect(heightOf(await settledArea(page, red.color))).toBeGreaterThan(1.1 * heightOf(start))
  // Поле по-прежнему принимает текст, а мышь, ушедшая со сцены на форму, его не выделяет
  await titleInput(page).fill('Renamed')
  await drag(page, [300, 350], [form.x + 60, form.y + 60])
  expect(await page.evaluate(() => getSelection()?.toString() ?? '')).toBe('')
  await expect(titleInput(page)).toHaveValue('Renamed')
})

test.describe('with fingers', () => {
  test.use({ hasTouch: true, viewport: PHONE })

  test('pinches with two fingers and goes on turning with the one left', async ({ page }) => {
    const red = await openRed(page, PHONE)
    const start = await settledArea(page, red.color)
    const fingers = await createFingers(page)

    await fingers.start({ id: 1, x: 150, y: 600 }, { id: 2, x: 250, y: 600 })
    for (const shift of [10, 20, 30]) {
      await fingers.move({ id: 1, x: 150 - shift, y: 600 }, { id: 2, x: 250 + shift, y: 600 })
    }
    const pinched = await settledArea(page, red.color)
    expect(heightOf(pinched) / heightOf(start)).toBeGreaterThan(1.5)
    expect(heightOf(pinched) / heightOf(start)).toBeLessThan(1.75)
    // Щипок не поворачивает: силуэт вырос одинаково в обе стороны
    expect(widthOf(pinched) / widthOf(start)).toBeCloseTo(heightOf(pinched) / heightOf(start), 0)

    await fingers.lift({ id: 2, x: 280, y: 600 })
    expect(await settledArea(page, red.color)).toEqual(pinched)
    for (const x of [230, 180, 130]) await fingers.move({ id: 2, x, y: 600 })
    expect(widthOf(await settledArea(page, red.color))).toBeLessThan(0.97 * widthOf(pinched))
    await fingers.lift()
  })
})
