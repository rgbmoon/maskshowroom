import { expect, test } from '@playwright/test'

import { oklchToHex } from '#src/utils/oklch'

import { installGlProbe } from './gl-probe'
import { createLacquerMask, serveMasks, showMask } from './masks'
import { capture } from './screen'
import type { Picture } from './screen'
import { waitStill } from './view-hands'

// Сравниваются снимки одной и той же сцены с разными названиями: фигура должна стоять
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const TITLES = {
  'three words': 'Red Demon King',
  'a title of 118 letters':
    'The Laughing Keeper of the Third Winter Gate, Carved for a Procession That Was Rained Off and Never Held Again in Town',
  'a word of 40 letters': 'Nightmarehunterofthenorthernshorelantern',
  'digits and signs': 'No. 7, 2/3 (v2) & Éclair Ñ',
}

/** Полоса, в которой снимки различаются, CSS-пиксели, и доля таких точек. */
const differenceOf = (before: Picture, after: Picture) => {
  const { width, height } = before
  const area = { left: width, right: 0, top: height, bottom: 0, share: 0 }
  for (let i = 0; i < width * height; i++) {
    if (![0, 1, 2].some((channel) => Math.abs(before.data[i * 4 + channel] - after.data[i * 4 + channel]) > 6)) continue
    const [x, y] = [i % width, Math.floor(i / width)]
    area.left = Math.min(area.left, x)
    area.right = Math.max(area.right, x + 1)
    area.top = Math.min(area.top, y)
    area.bottom = Math.max(area.bottom, y + 1)
    area.share += 1 / (width * height)
  }
  return area
}

for (const [width, height] of [
  [1440, 900],
  [820, 1180],
  [390, 844],
  [844, 390],
]) {
  test(`writes the title of the mask on the wall in its place at ${width}×${height}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width, height })
    await installGlProbe(page)
    const room = createLacquerMask(oklchToHex({ l: 0.48, c: 0.1, h: 25 }))
    const masks = ['Oni', ...Object.values(TITLES)].map((title, index) => ({
      ...room,
      id: `${'abcde'[index].repeat(8)}-1111-4111-8111-111111111111`,
      title,
    }))
    await serveMasks(page, masks)
    await page.goto(`/masks/${masks[0].id}`)
    await showMask(page, masks[0])
    await page.evaluate(() => document.fonts.ready)
    await waitStill(page)
    const short = await capture(page)
    const row = (await page.getByRole('navigation', { name: 'Masks' }).boundingBox())!
    const buttons = (await page.getByRole('group', { name: 'View' }).boundingBox())!
    const isRowAside = row.height > row.width

    for (const mask of masks.slice(1)) {
      await showMask(page, mask)
      await waitStill(page)
      const area = differenceOf(short, await capture(page))
      const caption = (await page.locator('h1').boundingBox())!

      expect(area.share, mask.title).toBeGreaterThan(0.005)
      // У короткого названия подпись ниже не бывает: буквы обоих стоят под ней
      const shortCaption = caption.y + 20
      expect(area.top).toBeGreaterThanOrEqual(shortCaption)
      expect(area.bottom).toBeLessThanOrEqual(isRowAside ? height : row.y)
      expect(area.left).toBeGreaterThanOrEqual(isRowAside ? row.x + row.width : 14)
      expect(area.right).toBeLessThanOrEqual(isRowAside ? buttons.x : width - 14)
    }
  })
}
