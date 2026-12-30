import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SphereGeometry } from 'three'

import { withShadowCopy } from '../tests/fixtures/shadow-copy'
import { createFaceShape } from '../tests/fixtures/shapes'

import { AdminApi } from './admin-api'
import { installGlProbe, liveObjects, waitFrames } from './gl-probe'
import { createLacquerMask, createWhiteMask, maskButton, serveMasks, showMask } from './masks'
import type { Mask } from './masks'
import { capture } from './screen'
import { changedArea, waitStill } from './view-hands'

/** Форма личины в её настоящих размерах: копия лежит в координатах сцены. */
const faceCopy = () => createFaceShape().scale(0.1, 0.12, 0.05)

const withCopy = (mask: Mask, copy = faceCopy()): Mask => ({ ...mask, glb: withShadowCopy(mask.glb, copy) })

/** Снимок страницы маски, когда на сцене всё остановилось. */
const shootPage = async (page: Page, mask: Mask) => {
  await page.unrouteAll()
  await serveMasks(page, [mask])
  await page.goto('/')
  await showMask(page, mask)
  await waitFrames(page, 2)
  await waitStill(page)
  return capture(page)
}

test('looks the same with a copy that only casts the shadow', async ({ page }) => {
  // Живая фигура рисует кадры всегда, а здесь ждут, пока сцена остановится
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await installGlProbe(page)
  const mask = createWhiteMask()

  const without = await shootPage(page, mask)
  const together = await shootPage(page, withCopy(mask))

  expect(changedArea(without, together, 2).share).toBeLessThan(0.0001)
})

test('takes the shadow from the copy and does not show the copy itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await installGlProbe(page)
  const mask = createLacquerMask()
  // Копия — шар внутри габаритов маски: ни прорезей, ни углов личины у него нет
  const ball = new SphereGeometry(0.06, 24, 16).translate(0, 0, -0.03)

  const without = await shootPage(page, mask)
  const together = await shootPage(page, withCopy(mask, ball))
  const controls = await page.getByRole('button', { name: 'Full figure' }).boundingBox()

  // Стена справа от маски: тень личины сменилась тенью шара, и стало светлее
  const { width, height } = without
  let [lighter, darker] = [0, 0]
  for (let y = 0; y < height * 0.6; y++) {
    for (let x = Math.floor(width * 0.66); x < width; x++) {
      const i = (y * width + x) * 4
      const shift = together.data[i] - without.data[i]
      if (shift > 40) lighter += 1
      if (shift < -40) darker += 1
    }
  }
  // Кадр вписан в место над кнопками: насколько оно ниже экрана, настолько мельче и маска с тенью
  const scale = (controls?.y ?? 0) / height
  expect(scale).toBeGreaterThan(0.8)
  expect(lighter / (width * height * scale ** 2)).toBeGreaterThan(0.01)
  expect(darker).toBeLessThan(lighter)

  // Белый шар в прорезях чёрной личины был бы виден: там по-прежнему только фигура
  const brightest = (picture: typeof without) => {
    let max = 0
    for (let y = Math.floor(height * 0.28); y < height * 0.34; y++) {
      for (let x = Math.floor(width * 0.5); x < width * 0.62; x++)
        max = Math.max(max, picture.data[(y * width + x) * 4])
    }
    return max
  }
  expect(brightest(together)).toBeLessThanOrEqual(brightest(without) + 12)
})

test('frees the copy together with its mask', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await installGlProbe(page)
  const [first, second] = [withCopy(createLacquerMask()), withCopy(createWhiteMask())]
  await serveMasks(page, [first, second])
  await page.goto('/')
  await showMask(page, first)
  await waitStill(page)
  await showMask(page, second)
  await waitStill(page)
  const before = await liveObjects(page)

  for (const { title } of [first, second]) {
    await maskButton(page, title).click()
    await expect(page.getByRole('status')).toHaveText(`${title} is ready.`)
    await waitStill(page)
  }

  expect(await liveObjects(page)).toEqual(before)
})

test('takes the same pictures with the copy and without it', async ({ page }) => {
  const mask = createWhiteMask()
  const shoot = async (subject: Mask) => {
    await page.unrouteAll()
    const api = new AdminApi()
    api.isSignedIn = true
    await api.install(page)
    const { id } = api.add(subject)
    await page.goto(`/admin/${id}`)
    await page.getByRole('button', { name: 'Take new pictures' }).click()
    await expect.poll(() => api.pictures.size).toBe(2)
    return [...api.pictures.values()]
  }

  const without = await shoot(mask)
  const together = await shoot(withCopy(mask))

  expect(together.map((picture, i) => picture.equals(without[i]))).toEqual([true, true])
})
