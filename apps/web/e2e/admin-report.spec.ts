import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import type { ModelReport } from '@maskshowroom/contracts/models'

import { AdminApi } from './admin-api'
import { expectNoSideScroll, fileInput, glbFile, saveButton, showroomList, slider, titleInput } from './admin-page'
import { createMasks } from './masks'
import { findColor } from './screen'

const REPORT: ModelReport = {
  triangles: 1_000_310,
  sizeBytes: 34_078_720,
  textures: { total: 3, resized: 1, maxSide: 4096 },
  light: { status: 'made', triangles: 59_999, sizeBytes: 11_115_000 },
}
const HEAVY_REPORT: ModelReport = { ...REPORT, light: { status: 'failed', targetTriangles: 60_000 } }

const setup = async (page: Page) => {
  const [red, green, blue] = await createMasks(page)
  const api = new AdminApi()
  api.isSignedIn = true
  await api.install(page)
  return { api, red, green, blue }
}

const checklist = (page: Page) => page.getByText('Before you upload: check the file')
const item = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: new RegExp(`^${title}`) })
const version = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Preview the mask as on' }).getByRole('radio', { name })
const announcement = (page: Page) => page.getByRole('status').filter({ hasText: 'The mask is checked.' })

test('tells what the file must be before it is chosen and folds the list afterwards', async ({ page }) => {
  const { api, red } = await setup(page)
  api.expectUpload(red)
  await page.goto('/admin/new')

  const agreement = page.getByText('The author of the mask agrees')
  await expect(agreement).toBeVisible()
  for (const text of ['up to 90 MB', 'up to 4096 pixels', 'up to 60,000 triangles', 'No Draco or KTX2']) {
    await expect(page.getByRole('listitem').filter({ hasText: text })).toBeVisible()
  }

  await fileInput(page).setInputFiles(glbFile(red.glb))
  await expect(agreement).toBeHidden()
  // Отчёта у модели нет — нет и блока
  await expect(page.getByRole('heading', { name: 'Mask check' })).toBeHidden()

  await checklist(page).focus()
  await page.keyboard.press('Enter')
  await expect(agreement).toBeVisible()
})

test('says what is fine, what was fixed, and shows the copy for phones', async ({ page }) => {
  const { api, red, green } = await setup(page)
  api.expectUpload(red, { light: green, report: REPORT })
  await page.goto('/admin/new')
  await fileInput(page).setInputFiles(glbFile(red.glb))

  await expect(announcement(page)).toHaveText('The mask is checked. All good: 1. Fixed by us: 2.')
  await expect(item(page, 'Computers')).toContainText('All good')
  await expect(item(page, 'Computers')).toContainText('1,000,310 triangles, 32.5 MB')
  await expect(item(page, 'Textures')).toContainText('Fixed by us')
  await expect(item(page, 'Textures')).toContainText('Too large: 1 of 3.')
  await expect(item(page, 'Phones')).toContainText('Fixed by us')
  await expect(item(page, 'Phones')).toContainText('59,999 triangles, 10.6 MB')
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()

  // Посадка при переключении остаётся
  await slider(page, 'Left – right').fill('60')
  const centerOf = async (color: typeof red.color) => {
    const area = await findColor(page, color)
    return area ? (area.left + area.right) / 2 : NaN
  }
  await expect(version(page, 'Desktop')).toBeChecked()
  await version(page, 'Desktop').focus()
  await page.keyboard.press('ArrowRight')
  await expect(version(page, 'Phone')).toBeChecked()
  await expect.poll(() => findColor(page, green.color)).not.toBeNull()
  expect(await findColor(page, red.color)).toBeNull()
  const shifted = await centerOf(green.color)
  await slider(page, 'Left – right').fill('0')
  await expect.poll(() => centerOf(green.color)).toBeLessThan(shifted - 0.02)

  await page.keyboard.press('Shift+Tab')
  await page.locator('label', { hasText: 'Desktop' }).click()
  await expect(version(page, 'Desktop')).toBeChecked()
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
})

test('explains a mask that is too heavy for phones and takes either answer', async ({ page }) => {
  const { api, red, green } = await setup(page)
  api.expectUpload(red, { report: HEAVY_REPORT })
  await page.goto('/admin/new')
  await titleInput(page).fill('Heavy')
  await fileInput(page).setInputFiles(glbFile(red.glb))

  const phones = item(page, 'Phones')
  const keep = page.getByRole('button', { name: 'Keep this file' })
  await expect(announcement(page)).toContainText('Needs you: 1.')
  await expect(phones).toContainText('Needs you')
  await expect(phones).toContainText('reduce the mesh to 60,000 triangles')
  await expect(version(page, 'Phone')).toBeHidden()

  await keep.click()
  await expect(keep).toBeHidden()
  await expect(page.getByText('You kept this file.')).toBeFocused()
  await saveButton(page).click()
  await expect(showroomList(page)).toBeVisible()
  expect(api.showrooms[0]).toMatchObject({ title: 'Heavy', modelId: red.id })

  // Отчёт виден и потом, а решение уже принято
  await page.getByRole('link', { name: 'Heavy' }).click()
  await expect(phones).toContainText('You kept this file.')
  await expect(keep).toBeHidden()

  api.expectUpload(green, { report: { ...REPORT, light: { status: 'not_needed' } } })
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Upload another file' }).click()
  await (await chooser).setFiles(glbFile(green.glb))
  await expect(phones).toContainText('light enough')
  await expect.poll(() => findColor(page, green.color)).not.toBeNull()
  await saveButton(page).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible()
  expect(api.showrooms[0].modelId).toBe(green.id)
})

test('saves a heavy mask without an answer and fits a phone', async ({ page }) => {
  const { api, red, green } = await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  api.expectUpload(red, { report: HEAVY_REPORT })
  await page.goto('/admin/new')
  await expectNoSideScroll(page)
  await titleInput(page).fill('Heavy')
  await fileInput(page).setInputFiles(glbFile(red.glb))
  await expect(item(page, 'Phones')).toContainText('Needs you')
  await expectNoSideScroll(page)
  await saveButton(page).click()
  await expect(showroomList(page).getByRole('listitem')).toHaveCount(1)

  const { id } = api.add(green, 'Light', { light: red, report: REPORT })
  await page.goto(`/admin/${id}`)
  await expect(version(page, 'Phone')).toBeVisible()
  await expectNoSideScroll(page)
})
