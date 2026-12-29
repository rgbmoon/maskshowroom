import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { createPalette } from '#src/utils/palette'
import { NOT_FOUND_FIXTURE, UNAUTHORIZED_FIXTURE } from '@maskshowroom/contracts/fixtures/errors'
import { SHOWROOM_LIST_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

import { createMasks, maskButton, maskHeading, serveMasks, showMask } from './masks'

const TITLES = SHOWROOM_LIST_FIXTURE.items.map((item) => item.title)

const tiles = (page: Page) => page.getByRole('list', { name: 'Masks' }).getByRole('listitem')

/**
 * Снимков у фикстуры нет. Без перехвата их запросы ушли бы через прокси на порт API: там тест загрузки слушает своим
 * сервером и принял бы их за файл.
 */
test.beforeEach(async ({ page }) => {
  await page.route('**/api/previews/*', (route) => route.fulfill({ status: 404, body: '' }))
})

const toRgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`

/** Каталог из такого числа масок без снимков. */
const serveCatalog = (page: Page, count: number) => {
  const items = Array.from({ length: count }, (_, i) => ({
    ...SHOWROOM_LIST_FIXTURE.items[1],
    id: `${String(10_000_000 + i)}-1111-4111-8111-111111111111`,
    title: `Mask ${i + 1}`,
  }))
  return page.route('**/api/showrooms', (route) => route.fulfill({ json: { items } }))
}

test('shows the masks from the catalog, each in its own color', async ({ page }) => {
  await page.route('**/api/showrooms', (route) => route.fulfill({ json: SHOWROOM_LIST_FIXTURE }))

  await page.goto('/')

  await expect(page).toHaveTitle('Mask showroom')
  await expect(page.getByRole('heading', { level: 1, name: 'Mask showroom' })).toBeVisible()
  await expect(page.getByText('Pick a mask. See it worn.')).toBeVisible()
  await expect(tiles(page)).toHaveText(TITLES)
  // Снимка нет ни у второй маски, ни у первой: её файл не пришёл
  await expect(tiles(page).getByRole('img')).toHaveCount(0)
  await expect(tiles(page).locator('img')).toHaveCount(0)
  await expect(tiles(page).locator('svg')).toHaveCount(2)
  for (const { title, roomColor } of SHOWROOM_LIST_FIXTURE.items) {
    await expect(maskButton(page, title)).toHaveCSS('color', toRgb(createPalette(roomColor).text))
  }
})

test('says that the masks are loading, did not load or are not there yet', async ({ page }) => {
  let answer: 'error' | 'empty' | 'masks' = 'error'
  // Первый ответ задержан, пока тест не увидит загрузку
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/showrooms', async (route) => {
    await gate
    if (answer === 'error') await route.fulfill({ status: 404, json: NOT_FOUND_FIXTURE })
    else await route.fulfill({ json: answer === 'empty' ? { items: [] } : SHOWROOM_LIST_FIXTURE })
  })

  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('Loading masks')

  release()
  await expect(page.getByRole('alert')).toContainText('The masks didn’t load')
  await expect(page.getByRole('alert')).toContainText('Check your connection and try again.')

  answer = 'empty'
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('status')).toContainText('Nothing on the wall yet')
  await expect(page.getByRole('status')).toContainText('New masks will show up here.')
  await expect(page.getByRole('alert')).toBeHidden()
  // Нажатой кнопки больше нет: фокус перешёл к заголовку
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  answer = 'masks'
  await page.reload()
  await expect(tiles(page)).toHaveText(TITLES)
})

for (const { name, size, columns } of [
  { name: 'desktop', size: [1440, 900], columns: { 2: 3, 7: 4, 8: 5, 20: 5, 21: 6 } },
  { name: 'wide desktop', size: [1920, 1080], columns: { 7: 4, 20: 5, 21: 7 } },
  { name: 'upright tablet', size: [820, 1180], columns: { 1: 2, 2: 3, 21: 3 } },
  { name: 'tablet on its side', size: [1180, 820], columns: { 2: 3, 21: 4 } },
  { name: 'phone', size: [390, 844], columns: { 1: 1, 2: 2, 21: 2 } },
  { name: 'phone on its side', size: [844, 390], columns: { 7: 4, 8: 5, 21: 5 } },
]) {
  test(`lays the masks out in columns: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: size[0], height: size[1] })

    for (const [count, expected] of Object.entries(columns)) {
      await page.unrouteAll()
      await serveCatalog(page, Number(count))
      await page.goto('/')
      await expect(tiles(page)).toHaveCount(Number(count))

      // Плитки и знак: сколько разных левых краёв, столько и колонок
      const lefts = await page.evaluate(() =>
        [...document.querySelectorAll('header, [aria-label=Masks] > li')].map((cell) =>
          Math.round(cell.getBoundingClientRect().left)
        )
      )
      expect(new Set(lefts).size, `${count} masks`).toBe(expected)
      // Последняя ячейка достаёт до правого нижнего угла
      const link = (await page.getByRole('link', { name: 'Terms of use' }).boundingBox())!
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      expect(height - link.y - link.height).toBeLessThan(20)
      if (Number(count) > 1) expect(size[0] - link.x - link.width).toBeLessThan(20)
    }
  })
}

test('loads the pictures below the screen only when they are near', async ({ page }) => {
  const items = Array.from({ length: 60 }, (_, i) => ({
    ...SHOWROOM_LIST_FIXTURE.items[1],
    id: `${String(10_000_000 + i)}-1111-4111-8111-111111111111`,
    title: `Mask ${i + 1}`,
    previewUrl: `/api/previews/${i + 1}`,
  }))
  const requested: number[] = []
  await page.route('**/api/showrooms', (route) => route.fulfill({ json: { items } }))
  await page.route('**/api/previews/*', async (route) => {
    requested.push(Number(route.request().url().split('/').at(-1)))
    await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')

  await expect.poll(() => requested).toContain(1)
  await page.waitForLoadState('networkidle')
  expect(requested).not.toContain(60)

  await maskButton(page, 'Mask 60').scrollIntoViewIfNeeded()
  await expect.poll(() => requested).toContain(60)
})

test('gets the 3D code ready in advance and does not start it', async ({ page }) => {
  await page.route('**/api/showrooms', (route) => route.fulfill({ json: SHOWROOM_LIST_FIXTURE }))
  const three = page.waitForResponse(/\/assets\/three-.*\.js/)

  await page.goto('/')
  await three
  await page.waitForLoadState('networkidle')

  await expect(page.locator('canvas')).toHaveCount(0)
})

test('does not download the admin panel for a visitor', async ({ page }) => {
  await serveMasks(page, await createMasks(page))
  await page.route('**/api/auth/me', (route) => route.fulfill({ status: 401, json: UNAUTHORIZED_FIXTURE }))
  const assets: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/assets/')) assets.push(pathname)
  })
  const isAdmin = (path: string) => path.includes('admin')

  await page.goto('/')
  await maskButton(page, 'Red').click()
  await expect(page.locator('canvas')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(assets).not.toHaveLength(0)
  expect(assets.filter(isAdmin)).toEqual([])
  // Предзагрузка тоже считается
  expect(await page.locator('link[href*=admin]').count()).toBe(0)

  // Те же признаки на самой панели: проверка выше не пуста
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(assets.filter(isAdmin).map((path) => path.split('.').at(-1))).toEqual(expect.arrayContaining(['js', 'css']))
})

test('returns to the same place of the list and to the same tile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 })
  const masks = await createMasks(page)
  await serveMasks(page, masks)
  await page.goto('/')
  const tile = maskButton(page, 'Blue')
  await tile.scrollIntoViewIfNeeded()
  const scrolled = await page.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(0)

  await showMask(page, masks[2])
  await page.goBack()

  await expect(tile).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
})

test('opens the terms of use and comes back', async ({ page }) => {
  await page.route('**/api/showrooms', (route) => route.fulfill({ json: SHOWROOM_LIST_FIXTURE }))
  await page.goto('/')

  await page.getByRole('link', { name: 'Terms of use' }).click()
  await expect(page).toHaveURL('/terms')
  await expect(page).toHaveTitle('Terms of use · Mask showroom')
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeFocused()

  await page.getByRole('link', { name: 'All masks' }).click()
  await expect(page).toHaveURL('/')
  await expect(tiles(page)).toHaveText(TITLES)
})

test('says that there is nothing at an unknown address', async ({ page }) => {
  await page.goto('/no/such/page')

  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to the masks' })).toHaveAttribute('href', '/')
})

test('says that there is no such mask and does not ask for it', async ({ page }) => {
  const masks = await createMasks(page)
  const { requests } = await serveMasks(page, masks)

  await page.goto('/masks/99999999-1111-4111-8111-111111111111')

  await expect(maskHeading(page, 'Mask not found')).toBeVisible()
  await expect(page).toHaveTitle('Mask not found · Mask showroom')
  await expect(page.locator('canvas')).toBeHidden()
  await page.waitForLoadState('networkidle')
  expect(requests.showrooms).toEqual([])

  await page.getByRole('link', { name: 'See all masks' }).click()
  await expect(tiles(page)).toHaveCount(3)
})

test('keeps the AI crawlers away and lets the search engines in', async ({ request }) => {
  const response = await request.get('/robots.txt')
  expect(response.headers()['content-type']).toContain('text/plain')

  const groups = (await response.text()).split('\n\n')
  expect(groups.find((group) => group.includes('User-agent: *'))).toMatch(/Disallow: \/admin\nDisallow: \/api$/)
  const ai = groups.find((group) => group.includes('User-agent: GPTBot'))!
  expect(ai.trim()).toMatch(/\nDisallow: \/$/)
  expect(ai).not.toMatch(/User-agent: (Googlebot|bingbot|Applebot|DuckDuckBot|YandexBot)$/im)
})
