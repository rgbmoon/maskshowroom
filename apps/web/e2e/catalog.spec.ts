import { expect, test } from '@playwright/test'

import { NOT_FOUND_FIXTURE, UNAUTHORIZED_FIXTURE } from '@maskshowroom/contracts/fixtures/errors'
import { SHOWROOM_LIST_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

const TITLES = SHOWROOM_LIST_FIXTURE.items.map((item) => item.title)

test('shows the masks from the catalog', async ({ page }) => {
  await page.route('**/api/showrooms', (route) => route.fulfill({ json: SHOWROOM_LIST_FIXTURE }))

  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'Mask showroom' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Masks' }).getByRole('listitem')).toHaveText(TITLES)
})

test('retries after an error and keeps the same stage element', async ({ page }) => {
  let failing = true
  // Первый ответ задержан, пока тест не увидит загрузку
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/showrooms', async (route) => {
    await gate
    await route.fulfill(failing ? { status: 404, json: NOT_FOUND_FIXTURE } : { json: SHOWROOM_LIST_FIXTURE })
  })

  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('Loading masks…')
  const stage = await page.getByRole('main').elementHandle()

  release()
  await expect(page.getByRole('alert')).toContainText('Could not load the masks.')

  failing = false
  await page.getByRole('button', { name: 'Try again' }).click()

  await expect(page.getByRole('list', { name: 'Masks' }).getByRole('listitem')).toHaveText(TITLES)
  await expect(page.getByRole('alert')).toBeHidden()
  expect(await page.getByRole('main').evaluate((node, before) => node === before, stage)).toBe(true)
})

test('does not download the admin panel for a visitor', async ({ page }) => {
  await page.route('**/api/showrooms', (route) => route.fulfill({ json: SHOWROOM_LIST_FIXTURE }))
  await page.route('**/api/auth/me', (route) => route.fulfill({ status: 401, json: UNAUTHORIZED_FIXTURE }))
  const assets: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/assets/')) assets.push(pathname)
  })
  const isAdmin = (path: string) => path.includes('admin')

  await page.goto('/')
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

test('says that there is nothing at an unknown address', async ({ page }) => {
  await page.goto('/no/such/page')

  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to the masks' })).toHaveAttribute('href', '/')
})
