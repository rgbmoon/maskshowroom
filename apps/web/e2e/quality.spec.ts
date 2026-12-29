import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { AdminApi } from './admin-api'
import { installFrameClock, setFrameCost } from './frame-clock'
import { waitFrames } from './gl-probe'
import { createLacquerMask, createMasks, serveMasks, showMask } from './masks'
import { decodePng, findColor } from './screen'
import { changedArea, createFingers } from './view-hands'

const PHONE = { width: 390, height: 844 }

/** Сколько точек канваса приходится на CSS-пиксель. */
const densityOf = (page: Page): Promise<number> =>
  page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth)

/** Открывает маску там, где кадр длится `cost` мс. */
const open = async (page: Page, cost: number, query = '') => {
  await installFrameClock(page, cost)
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  await page.goto(`/masks/${red.id}${query}`)
  await showMask(page, red)
  await waitFrames(page, 2)
  return red
}

test.describe('on a phone', () => {
  test.use({ viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  // Кадр в полной плотности программная отрисовка рисует почти секунду
  test.setTimeout(120_000)

  test('keeps the full quality while the frames are fast, whatever the address asks for', async ({ page }) => {
    await open(page, 5, '?level=6&phone=weak')

    await waitFrames(page, 20)

    expect(await densityOf(page)).toBe(2)
    // Подпись проверки есть только в сборке для разработки
    await expect(page.locator('body > output')).toHaveCount(0)
  })

  test('shows the first mask already at the step the phone can afford', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: number[] = []
      Object.assign(window, { seen })
      // Таймер из кадра срабатывает, когда всё в этом кадре уже нарисовано
      const look = () => {
        const canvas = document.querySelector('canvas')
        if (canvas && canvas.clientWidth > 0 && !document.querySelector('[class*="still"]')) {
          seen.push(canvas.width / canvas.clientWidth)
        }
        requestAnimationFrame(() => setTimeout(look))
      }
      look()
    })
    const red = await open(page, 30)

    await waitFrames(page, 5)

    const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen)
    expect(new Set(seen)).toEqual(new Set([1]))
    expect(await findColor(page, red.color)).not.toBeNull()
  })

  test('waits for the end of the gesture unless the frames are very long', async ({ page }) => {
    const red = await open(page, 5)
    const fingers = await createFingers(page)
    await fingers.start({ id: 1, x: 200, y: 400 })

    await setFrameCost(page, 40)
    // Двух окон хватило бы, чтобы решиться
    await waitFrames(page, 40)
    expect(await densityOf(page)).toBe(2)
    await fingers.lift()
    await expect.poll(() => densityOf(page)).toBeLessThan(2)

    const before = (await findColor(page, red.color))!
    await fingers.start({ id: 1, x: 200, y: 400 })
    await setFrameCost(page, 70)
    await expect.poll(() => densityOf(page), { timeout: 40_000 }).toBe(1)
    // Канвас стал мельче, а маска на экране осталась того же размера
    const after = (await findColor(page, red.color))!
    expect(Math.abs(after.right - after.left - (before.right - before.left))).toBeLessThan(0.03)
    await fingers.lift()
  })
})

test('takes the same pictures at the lowest quality as at the highest', async ({ context }) => {
  test.setTimeout(180_000)
  const shoot = async (cost: number) => {
    const page = await context.newPage()
    await page.setViewportSize({ width: 900, height: 600 })
    await installFrameClock(page, cost)
    const api = new AdminApi()
    api.isSignedIn = true
    await api.install(page)
    const { id } = api.add(createLacquerMask())
    await page.goto(`/admin/${id}`)
    await page.getByRole('button', { name: 'Take new pictures' }).click()
    await expect.poll(() => api.pictures.size, { timeout: 60_000 }).toBe(2)
    const picture = await decodePng(page, api.pictures.get(api.showrooms[0].previewUrl!)!)
    await page.close()
    return picture
  }

  const [full, low] = [await shoot(5), await shoot(60)]

  expect([low.width, low.height]).toEqual([512, 512])
  expect(changedArea(full, low, 2).share).toBeLessThan(0.001)
})
