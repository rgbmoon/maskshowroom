import { expect, test } from '@playwright/test'

import { NOT_FOUND_FIXTURE } from '@maskshowroom/contracts/fixtures/errors'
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
