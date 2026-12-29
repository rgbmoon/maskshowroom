import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { createGlb } from '../tests/fixtures/glb'
import { createPng } from '../tests/fixtures/images'

import { drawCalls, installGlProbe, waitFrames } from './gl-probe'
import { createMasks, serveMasks, showMask } from './masks'
import type { Mask } from './masks'
import { areaOf, capture, decodePng, findColor } from './screen'
import type { Picture } from './screen'
import { changedArea } from './view-hands'

const SIZE = { width: 1440, height: 900 }

/**
 * Сцена с фигурой в красной маске. Мышь ещё не двигалась, и голове не на что смотреть. Маска плоская: чем сильнее отвёрнуто
 * лицо, тем она уже, а у толстой ширину добавил бы бок.
 */
const openRed = async (page: Page): Promise<Mask> => {
  const [thick] = await createMasks(page)
  const color = { mimeType: 'image/png', data: createPng(64, thick.color) } as const
  const red = { ...thick, glb: createGlb({ size: [20, 16, 0.4], color, unlit: true }) }
  await serveMasks(page, [red])
  await installGlProbe(page)
  await page.setViewportSize(SIZE)
  await page.goto(`/masks/${red.id}`)
  await showMask(page, red)
  await waitFrames(page, 2)
  return red
}

/**
 * Двигает мышь и возвращает кадр, который страница нарисовала первым после этого. Копия снимается в том же кадре: позже
 * буфер WebGL уже пуст, а следующий кадр мог бы скрыть опоздание.
 */
const nextFrame = async (page: Page, x: number, y: number): Promise<Picture> => {
  const copy = await page.evaluateHandle(() => {
    const canvas = document.querySelector('canvas')!
    return {
      // Окно узнаёт о событии после сцены, поэтому её кадр уже заказан раньше нашего
      png: new Promise<string>((resolve) => {
        const onMove = () =>
          requestAnimationFrame(() => {
            const target = document.createElement('canvas')
            target.width = canvas.width
            target.height = canvas.height
            target.getContext('2d')!.drawImage(canvas, 0, 0)
            resolve(target.toDataURL('image/png').split(',')[1])
          })
        window.addEventListener('pointermove', onMove, { once: true })
      }),
    }
  })
  await page.mouse.move(x, y)
  return decodePng(page, Buffer.from(await copy.evaluate(({ png }) => png), 'base64'))
}

test('breathes when nobody touches it and stands still with reduced motion', async ({ page, context }) => {
  // Время сцены идёт по её кадрам, а программная отрисовка выдаёт их медленно
  test.setTimeout(120_000)
  const red = await openRed(page)
  const before = await capture(page)
  await expect
    .poll(async () => changedArea(before, await capture(page)).share, { timeout: 60_000 })
    .toBeGreaterThan(0.01)
  expect(await findColor(page, red.color)).not.toBeNull()
  await page.close()

  const still = await context.newPage()
  await still.emulateMedia({ reducedMotion: 'reduce' })
  await openRed(still)
  await still.mouse.move(100, 100)
  const [draws, picture] = [await drawCalls(still), await capture(still)]
  // Дольше паузы, после которой живая фигура начинает шевелиться
  await still.waitForFunction(
    (until) => performance.now() > until,
    await still.evaluate(() => performance.now() + 5000)
  )
  await waitFrames(still, 30)
  expect(await drawCalls(still)).toBe(draws)
  expect(changedArea(picture, await capture(still), 0).share).toBe(0)
})

test('shows the turn in the very next frame, the feet included', async ({ page }) => {
  const red = await openRed(page)
  await page.mouse.move(900, 600)
  await page.mouse.wheel(0, 200)
  await page.mouse.down()
  // Камера доходит до общего плана
  await expect
    .poll(async () => {
      const { top, bottom } = (await findColor(page, red.color))!
      return bottom - top
    })
    .toBeLessThan(0.13)
  const before = await nextFrame(page, 901, 600)

  // 60 градусов одним движением
  const after = await nextFrame(page, 601, 600)

  const [from, to] = [before, after].map((picture) => areaOf(picture, red.color)!)
  expect((to.right - to.left) / (from.right - from.left)).toBeLessThan(0.7)
  expect(changedArea(before, after).bottom).toBeGreaterThan(0.85)
  await page.mouse.up()
})

test('turns the head to the cursor, also over the interface', async ({ page }) => {
  const red = await openRed(page)
  const look = async () => {
    const { left, right, top } = (await findColor(page, red.color))!
    return { middle: (left + right) / 2, top }
  }

  await page.mouse.move(SIZE.width - 5, 300)
  await waitFrames(page, 10)
  const right = await look()

  // Ссылка лежит поверх сцены, внизу слева. Переступая с ноги на ногу, фигура тоже уходит вбок, но лица не опускает
  const link = (await page.getByRole('link').first().boundingBox())!
  await page.mouse.move(link.x + 5, link.y + 5)
  await expect
    .poll(async () => {
      const { middle, top } = await look()
      return { isLeft: middle < right.middle - 0.03, isLower: top > right.top + 0.02 }
    })
    .toEqual({ isLeft: true, isLower: true })
})
