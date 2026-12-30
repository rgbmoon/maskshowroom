import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { drawCalls, installGlProbe, liveObjects, waitFrames } from './gl-probe'
import {
  createLacquerMask,
  createLitMask,
  createMasks,
  expectMaskReady,
  fulfillModel,
  maskButton,
  maskHeading,
  serveMasks,
  showMask,
} from './masks'
import type { Mask } from './masks'
import { findColor } from './screen'

const isOnScreen = async (page: Page, { color }: Mask) => (await findColor(page, color)) !== null

test('shows the chosen mask whole, in its own colors, on any screen', async ({ page }) => {
  // Живая фигура рисуется без перерыва, и снимки ждут процессор. Движение проверяет motion.spec.ts
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const [red, green] = await createMasks(page)
  await serveMasks(page, [red, green])
  await page.goto('/')

  for (const mask of [red, green]) {
    await showMask(page, mask)

    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [820, 1180],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => findColor(page, mask.color)).not.toBeNull()
      const area = (await findColor(page, mask.color))!
      expect(area.left).toBeGreaterThan(0.02)
      expect(area.right).toBeLessThan(0.98)
      expect(area.top).toBeGreaterThan(0.02)
      expect(area.bottom).toBeLessThan(0.98)
      // Ширина кадра зависит от экрана, высота почти постоянна: по ней видно, что маска не потерялась
      // Снизу до пятой части экрана занимают ряд и кнопки: маска стоит в том, что осталось
      expect(area.bottom - area.top).toBeGreaterThan(0.15)
    }
  }
  expect(await isOnScreen(page, red)).toBe(false)
})

test('keeps the previous mask after a file error and recovers on retry', async ({ page }) => {
  const [red, green] = await createMasks(page)
  const { answers } = await serveMasks(page, [red, green])
  await page.goto('/')
  await showMask(page, red)

  answers.model = (route) => route.fulfill({ status: 500, body: '' })
  await maskButton(page, green.title).click()
  await expect(page.getByRole('alert')).toContainText(`${green.title} didn’t load`)
  expect(await isOnScreen(page, red)).toBe(true)

  answers.model = fulfillModel
  await page.getByRole('button', { name: 'Try again' }).click()
  await expectMaskReady(page)
  await expect(page.getByRole('alert')).toBeHidden()
  await expect.poll(() => isOnScreen(page, green)).toBe(true)
  // Прежняя видна снаружи круга, пока он не дошёл до края
  await expect.poll(() => isOnScreen(page, red)).toBe(false)
})

test('leaves only the last of several quick choices', async ({ page }) => {
  const masks = await createMasks(page)
  const [red, green, blue] = masks
  const { requests, answers } = await serveMasks(page, masks)
  // Первые два файла приходят, когда третья маска уже на экране
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  answers.model = async (route, mask) => {
    if (mask !== blue) await gate
    // Отменённый запрос отвечать уже некому
    await fulfillModel(route, mask).catch(() => {})
  }
  await page.goto('/')

  for (const { title } of [red, green]) {
    await maskButton(page, title).click()
    await expect.poll(() => requests.models).toContain(title)
  }
  await showMask(page, blue)
  release()
  await waitFrames(page, 10)

  await expectMaskReady(page)
  expect(await isOnScreen(page, blue)).toBe(true)
  expect(await isOnScreen(page, red)).toBe(false)
  expect(await isOnScreen(page, green)).toBe(false)
})

test('renews an expired link once', async ({ page }) => {
  const [red] = await createMasks(page)
  const { requests, answers } = await serveMasks(page, [red])
  answers.model = (route, mask) =>
    requests.models.length === 1 ? route.fulfill({ status: 403, body: '' }) : fulfillModel(route, mask)
  await page.goto('/')

  await showMask(page, red)
  expect(requests).toEqual({ showrooms: ['Red', 'Red'], models: ['Red', 'Red'] })
})

test('reports an error when the renewed link is refused too', async ({ page }) => {
  const [red] = await createMasks(page)
  const { requests, answers } = await serveMasks(page, [red])
  answers.model = (route) => route.fulfill({ status: 403, body: '' })
  await page.goto('/')

  await maskButton(page, red.title).click()

  await expect(page.getByRole('alert')).toContainText(`${red.title} didn’t load`)
  expect(requests.models).toHaveLength(2)
})

test('does not grow the video memory over 20 changes and keeps the canvas', async ({ page }) => {
  // Двадцать смен с программной отрисовкой занимают большую часть обычного лимита
  test.setTimeout(90_000)
  // Память занимают модели, а не движение: стоящая фигура не тратит время на лишние кадры
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const masks = [...(await createMasks(page)), createLacquerMask(), createLitMask()]
  await serveMasks(page, masks)
  await installGlProbe(page)
  await page.goto('/')

  // Первый круг прогревает то, что three.js создаёт один раз на всё время
  for (const mask of masks) await showMask(page, mask)
  await waitFrames(page, 2)
  const before = await liveObjects(page)
  expect(before).toMatchObject({ ImageBitmap: 2 })
  expect(before.Buffer).toBeGreaterThan(0)
  const canvas = await page.locator('canvas').elementHandle()

  for (let i = 0; i < 20; i++) await showMask(page, masks[i % masks.length])
  await waitFrames(page, 2)

  expect(await liveObjects(page)).toEqual(before)
  await expect(page.locator('canvas')).toHaveCount(1)
  expect(await page.locator('canvas').evaluate((node, first) => node === first, canvas)).toBe(true)
})

test('draws nothing while the scene stands still', async ({ page }) => {
  // Живая фигура шевелится и сама
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  await installGlProbe(page)
  await page.goto('/')
  await showMask(page, red)
  await waitFrames(page, 5)
  const before = await drawCalls(page)
  expect(before).toBeGreaterThan(0)

  await waitFrames(page, 60)
  expect(await drawCalls(page)).toBe(before)

  await page.setViewportSize({ width: 500, height: 500 })
  await expect.poll(() => drawCalls(page)).toBeGreaterThan(before)
})

test('redraws in full sharpness when the pixel density changes and the size does not', async ({ page }) => {
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  await page.setViewportSize({ width: 800, height: 600 })
  // Плотность подставная: эмуляция Chromium меняет devicePixelRatio, но события об этом странице не шлёт
  await page.addInitScript(() => {
    let density = 1
    const queries: { media: string; target: EventTarget }[] = []
    Object.defineProperty(window, 'devicePixelRatio', { get: () => density })
    window.matchMedia = (media) => {
      const target = new EventTarget()
      queries.push({ media, target })
      return target as MediaQueryList
    }
    window.addEventListener('test:density', (event) => {
      const previous = `(resolution: ${density}dppx)`
      density = (event as CustomEvent<number>).detail
      for (const { media, target } of [...queries]) {
        if (media === previous) target.dispatchEvent(new Event('change'))
      }
    })
  })
  await page.goto('/')
  await showMask(page, red)
  const canvasWidth = () => page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.width)
  await expect.poll(canvasWidth).toBe(800)

  // Второй переход проверяет, что сцена продолжает следить; 3 упирается в потолок 2
  for (const [density, width] of [
    [1.5, 1200],
    [3, 1600],
  ]) {
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent('test:density', { detail })), density)
    await expect.poll(canvasWidth).toBe(width)
  }
})

test('brings the mask back after a lost context', async ({ page }) => {
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  await installGlProbe(page)
  await page.goto('/')
  await showMask(page, red)

  await page.evaluate(() => window.glProbe.loseContext())
  await expect.poll(() => isOnScreen(page, red)).toBe(false)
  await page.evaluate(() => window.glProbe.restoreContext())

  await expect.poll(() => isOnScreen(page, red)).toBe(true)
})

test('explains that there is no WebGL', async ({ page }) => {
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })

  await page.goto('/')
  await maskButton(page, red.title).click()

  await expect(page.getByRole('status')).toHaveText('3D is off in this browser.')
  await expect(maskHeading(page, red.title)).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('shows the list before three.js arrives and loads the mask chosen meanwhile', async ({ page }) => {
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/assets/three-*.js', async (route) => {
    await gate
    await route.continue()
  })

  // Событие load ждало бы и three.js
  await page.goto('/', { waitUntil: 'commit' })
  await maskButton(page, red.title).click()
  await expect(page.getByRole('status')).toHaveText(`Loading ${red.title}`)
  await expect(page.locator('canvas')).toHaveCount(0)

  release()
  await expectMaskReady(page)
})

test('says when three.js did not load', async ({ page }) => {
  const [red] = await createMasks(page)
  await serveMasks(page, [red])
  await page.route('**/assets/three-*.js', (route) => route.abort())

  await page.goto('/')
  await maskButton(page, red.title).click()

  await expect(page.getByRole('alert')).toContainText('The 3D view didn’t load')
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
})
