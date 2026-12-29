import { devices, expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { DEFAULT_MASK_FIT } from '@maskshowroom/contracts/constants'
import { MODEL_LINK_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { Showroom } from '@maskshowroom/contracts/showrooms'

import { createMasks, expectMaskReady, fulfillModel, serveMasks } from './masks'
import { findColor } from './screen'

/** Маска, у которой полная версия красная, а лёгкая — зелёная. */
const openMask = async (page: Page, { hasLight = true } = {}) => {
  const [red, green] = await createMasks(page)
  await serveMasks(page, [red])
  const downloads: string[] = []
  for (const [name, mask] of Object.entries({ full: red, light: green })) {
    await page.route(`**/api/models/${name}`, async (route) => {
      downloads.push(name)
      await fulfillModel(route, mask)
    })
  }
  const linkTo = (name: string) => ({ ...MODEL_LINK_FIXTURE, url: `/api/models/${name}` })
  const { id, title, roomColor } = red
  const showroom: Showroom = {
    id,
    title,
    roomColor,
    previewUrl: null,
    cutoutUrl: null,
    model: linkTo('full'),
    lightModel: hasLight ? linkTo('light') : null,
    fit: DEFAULT_MASK_FIT,
  }
  await page.route(`**/api/showrooms/${id}`, (route) => route.fulfill({ json: showroom }))

  await page.goto(`/masks/${id}`)
  await expectMaskReady(page)
  return { red, green, downloads }
}

test('a computer loads the full mask', async ({ page }) => {
  const { red, downloads } = await openMask(page)

  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
  expect(downloads).toEqual(['full'])
})

test.describe('on a phone', () => {
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7']
  test.use({ viewport, userAgent, isMobile, hasTouch })

  test('loads the lighter copy', async ({ page }) => {
    const { green, downloads } = await openMask(page)

    await expect.poll(() => findColor(page, green.color)).not.toBeNull()
    expect(downloads).toEqual(['light'])
  })

  test('loads the full mask when there is no copy', async ({ page }) => {
    const { downloads } = await openMask(page, { hasLight: false })

    expect(downloads).toEqual(['full'])
  })
})
