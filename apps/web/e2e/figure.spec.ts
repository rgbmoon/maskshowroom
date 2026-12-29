import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'

import { installGlProbe, liveObjects, waitFrames } from './gl-probe'
import { FIGURE_FILE, createLitMask, createMasks, maskButton, refuse, serveMasks, showMask } from './masks'
import type { Mask } from './masks'
import { capture, findColor } from './screen'
import { changedArea, drag, settledArea, waitStill } from './view-hands'

// Здесь важны место фигуры и её загрузка, а не движение: фигура стоит, и снимки можно сравнивать. Живую проверяет motion.spec.ts
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const DESKTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }

/** Готовит страницу и считает запросы модели фигуры; `answer` решает, что на них ответить. */
const prepare = async (page: Page, masks: Mask[], answer = (route: Route) => route.continue()) => {
  const files: string[] = []
  await serveMasks(page, masks)
  await installGlProbe(page)
  await page.route(FIGURE_FILE, async (route) => {
    files.push(new URL(route.request().url()).pathname)
    await answer(route)
  })
  await page.goto('/')
  return files
}

const showFullPlan = async (page: Page, { width, height }: { width: number; height: number }) => {
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.wheel(0, 200)
  await waitStill(page)
}

for (const { name, size, isPhone, file } of [
  { name: 'desktop', size: DESKTOP, isPhone: false, file: /\/figure-(?!lite)/ },
  { name: 'phone', size: PHONE, isPhone: true, file: /\/figure-lite-/ },
]) {
  test.describe(name, () => {
    test.use({ viewport: size, hasTouch: isPhone, isMobile: isPhone })

    test('stands under the mask on both plans and leaves the mask alone when it does not load', async ({
      page,
      context,
    }) => {
      const [red] = await createMasks(page)
      const bare = await context.newPage()
      const files = await prepare(page, [red])
      await prepare(bare, [red], refuse)
      for (const each of [page, bare]) {
        await showMask(each, red)
        await waitStill(each)
      }
      expect(files).toHaveLength(1)
      expect(files[0]).toMatch(file)
      await expect(bare.getByRole('alert')).toBeHidden()

      const close = changedArea(await capture(bare), await capture(page))
      expect(close.share).toBeGreaterThan(0.2)
      expect(close.bottom).toBe(1)
      // Маска стоит там же и видна целиком
      const [masked, alone] = [await settledArea(page, red.color), await settledArea(bare, red.color)]
      // На кромке маски сглаживание смешивает её цвет с тем, что позади
      expect(masked).toEqual({ ...alone, share: expect.closeTo(alone.share, 3) as unknown })

      for (const each of [page, bare]) await showFullPlan(each, size)
      const full = changedArea(await capture(bare), await capture(page))
      expect(full.share).toBeGreaterThan(0.1)
      // Стопы в кадре, и под ними ещё виден пол
      expect(full.bottom).toBeGreaterThan(0.85)
      expect(full.bottom).toBeLessThan(0.99)
    })
  })
}

test('never hides the mask behind the body while it faces the viewer', async ({ page, context }) => {
  // Двадцать четыре снимка с программной отрисовкой
  test.setTimeout(120_000)
  const [red] = await createMasks(page)
  const bare = await context.newPage()
  await prepare(page, [red])
  await prepare(bare, [red], refuse)
  for (const each of [page, bare]) {
    await each.setViewportSize(DESKTOP)
    await showMask(each, red)
  }

  // Со стартового поворота -0,34 полный оборот по 30 градусов
  const step = DESKTOP.height / 6
  for (let turn = -0.34 + Math.PI / 6; turn < 2 * Math.PI - 0.34; turn += Math.PI / 6) {
    const shares: number[] = []
    for (const each of [page, bare]) {
      await drag(each, [200, 700], [200 + step, 700])
      shares.push((await settledArea(each, red.color)).share)
    }
    const [masked, alone] = shares
    if (Math.cos(turn) > 0) expect(masked / alone, `turn ${turn}`).toBeGreaterThan(0.97)
  }
})

test('comes with the first mask, not after it', async ({ page }) => {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const [red] = await createMasks(page)
  await prepare(page, [red], async (route) => {
    await gate
    await route.continue()
  })

  await maskButton(page, red.title).click()
  await expect(page.getByRole('status')).toHaveText(/Loading Red/)
  await waitFrames(page, 20)
  await expect(page.getByRole('status')).toHaveText(/Loading Red/)
  expect(await findColor(page, red.color)).toBeNull()

  release()
  await showMask(page, red)
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
})

test('lets the mask appear alone when the figure hangs and comes with the next mask', async ({ page, context }) => {
  // Предел ожидания считают кадры сцены, а программная отрисовка выдаёт их медленно
  test.setTimeout(120_000)
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const [red, green] = await createMasks(page)
  const bare = await context.newPage()
  await prepare(bare, [red, green], refuse)
  await showMask(bare, red)
  await waitStill(bare)
  const alone = await capture(bare)

  const files = await prepare(page, [red, green], async (route) => {
    await gate
    await route.continue()
  })
  await maskButton(page, red.title).click()
  await expect(page.getByRole('status')).toHaveText('Red is ready.', { timeout: 60_000 })
  await waitStill(page)
  expect(changedArea(alone, await capture(page), 2).share).toBeLessThan(0.0005)

  // Ответ пришёл, но под маской, которая уже на экране, фигура не возникает
  const loaded = page.waitForResponse(/\/assets\/figure-/)
  release()
  await (await loaded).finished()
  await waitFrames(page, 30)
  await waitStill(page)
  expect(changedArea(alone, await capture(page), 2).share).toBeLessThan(0.0005)

  for (const each of [page, bare]) {
    await showMask(each, green)
    await waitStill(each)
  }
  expect(files).toHaveLength(1)
  expect(changedArea(await capture(bare), await capture(page)).share).toBeGreaterThan(0.2)
})

test('tries again with the next mask after a failure', async ({ page, context }) => {
  const [red, green] = await createMasks(page)
  const usual = await context.newPage()
  let isRefused = true
  const files = await prepare(page, [red, green], (route) => (isRefused ? refuse(route) : route.continue()))
  await showMask(page, red)
  const attempts = files.length
  isRefused = false
  await showMask(page, green)
  await waitStill(page)

  await prepare(usual, [red, green])
  for (const mask of [red, green]) await showMask(usual, mask)
  await waitStill(usual)

  expect(files).toHaveLength(attempts + 1)
  expect(changedArea(await capture(usual), await capture(page), 2).share).toBeLessThan(0.0005)
})

test('is loaded once and takes no more memory over 20 changes and a visit to the list', async ({ page }) => {
  test.setTimeout(90_000)
  const masks = [...(await createMasks(page)), createLitMask()]
  const files = await prepare(page, masks)
  for (const mask of masks) await showMask(page, mask)
  await waitStill(page)
  const before = await liveObjects(page)
  const picture = await capture(page)

  for (let i = 0; i < 20; i++) await showMask(page, masks[i % masks.length])
  await page.keyboard.press('Escape')
  await expect(page.locator('canvas')).toBeHidden()
  await showMask(page, masks[3])
  await waitStill(page)

  expect(files).toHaveLength(1)
  expect(await liveObjects(page)).toEqual(before)
  expect(changedArea(picture, await capture(page), 2).share).toBeLessThan(0.0005)
})
