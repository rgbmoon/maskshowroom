import { writeFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { MODEL_MAX_BYTES } from '@maskshowroom/contracts/constants'
import type { ErrorCode } from '@maskshowroom/contracts/errors'

import { AdminApi, PASSWORD, refusal } from './admin-api'
import {
  exact,
  expectNoSideScroll,
  fileInput,
  glbFile,
  saveButton,
  showroomList,
  signIn,
  slider,
  titleInput,
} from './admin-page'
import { createMasks } from './masks'
import { findColor } from './screen'

const setup = async (page: Page, { isSignedIn = true } = {}) => {
  const [red, green] = await createMasks(page)
  const api = new AdminApi()
  api.isSignedIn = isSignedIn
  await api.install(page)
  return { api, red, green }
}

/** Середина маски на экране, доля ширины. */
const centerOf = async (page: Page, color: Parameters<typeof findColor>[1]): Promise<number> => {
  const area = await findColor(page, color)
  return area ? (area.left + area.right) / 2 : NaN
}

test('goes from signing in to deleting a showroom', async ({ page }) => {
  const { api, red } = await setup(page, { isSignedIn: false })
  api.expectUpload(red)

  await page.goto('/admin')
  await expect(page).toHaveURL('/admin/login')
  await expect(page.getByRole('textbox', { name: 'Login' })).toBeFocused()
  await signIn(page)
  await expect(page).toHaveURL('/admin')
  await expect(page.getByText('No showrooms yet.')).toBeVisible()

  await page.getByRole('link', { name: 'New showroom' }).click()
  await expect(page.getByText('The mask will appear here.')).toBeVisible()
  await titleInput(page).fill('  Red fox ')
  await fileInput(page).setInputFiles(glbFile(red.glb))
  await expect(page.getByText('The model is on the server.')).toBeVisible()
  // Модель видна до сохранения
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
  expect(api.showrooms).toHaveLength(0)
  await saveButton(page).click()

  await expect(page).toHaveURL('/admin')
  // Рядом может ещё стоять «Loading the showrooms…»
  await expect(page.getByRole('status').filter({ hasText: '“Red fox” is on the site.' })).toBeVisible()
  await expect(showroomList(page).getByRole('listitem')).toHaveCount(1)
  await expect(showroomList(page).getByRole('time')).toHaveAttribute('datetime', api.showrooms[0].updatedAt)

  await page.getByRole('link', { name: 'Red fox' }).click()
  await expect(titleInput(page)).toHaveValue('Red fox')
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
  const [center, downloads] = [await centerOf(page, red.color), api.requests.length]
  await slider(page, 'Left – right').fill('60')
  await expect.poll(() => centerOf(page, red.color)).toBeGreaterThan(center + 0.02)
  // Число принимает и то, чего нет на ползунке
  await exact(page, 'Scale').fill('0.5')
  await exact(page, 'Turn').fill('90')
  expect(api.requests).toHaveLength(downloads)
  await saveButton(page).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible()
  expect(api.showrooms[0].fit).toEqual({ scale: 0.5, offset: [60, 0, 0], rotation: [0, 90, 0] })

  await page.reload()
  await expect(exact(page, 'Left – right')).toHaveValue('60')
  await expect(exact(page, 'Scale')).toHaveValue('0.5')

  await page.getByRole('link', { name: 'Back to the list' }).click()
  const remove = page.getByRole('button', { name: 'Delete “Red fox”' })
  await remove.click()
  const dialog = page.getByRole('dialog', { name: 'Delete “Red fox”?' })
  await expect(dialog).toContainText('deleted from the server in a day, unless another showroom uses it')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(remove).toBeFocused()
  await remove.click()
  await dialog.getByRole('button', { name: 'Delete' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByText('“Red fox” was deleted.')).toBeFocused()
  await expect(page.getByText('No showrooms yet.')).toBeVisible()
  expect(api.showrooms).toHaveLength(0)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(api.isSignedIn).toBe(false)
})

test('explains every failure to sign in', async ({ page }) => {
  const { api } = await setup(page, { isSignedIn: false })
  await page.goto('/admin/login')
  const alert = page.getByRole('alert')

  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('textbox', { name: 'Login' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Login' })).toHaveAccessibleDescription('Enter your login.')

  await signIn(page, 'wrong')
  await expect(alert).toHaveText('Wrong login or password.')
  await expect(page.getByLabel('Password')).toBeFocused()
  await expect(page.getByLabel('Password')).toHaveAccessibleDescription('Wrong login or password.')

  api.overrides.set('POST /api/auth/login', refusal(429, 'too_many_requests'))
  await signIn(page)
  await expect(alert).toContainText('Too many attempts.')

  api.overrides.set('POST /api/auth/login', null)
  await signIn(page)
  await expect(alert).toContainText('Could not reach the server.')

  api.overrides.delete('POST /api/auth/login')
  await signIn(page)
  await expect(page).toHaveURL('/admin')
})

test('returns to the requested page after signing in, but only inside the panel', async ({ page }) => {
  const { api, red } = await setup(page, { isSignedIn: false })
  const { id } = api.add(red)

  await page.goto(`/admin/${id}`)
  await signIn(page)
  await expect(page).toHaveURL(`/admin/${id}`)
  await expect(titleInput(page)).toHaveValue('Red')

  for (const next of ['https://example.com/admin/new', '//example.com/admin/new', '/admin/../', '/\\example.com']) {
    api.isSignedIn = false
    await page.goto(`/admin/login?next=${encodeURIComponent(next)}`)
    await signIn(page)
    await expect(page).toHaveURL('/admin')
  }
})

test('says what to do about every refused file and accepts the next one', async ({ page }) => {
  const { api, red } = await setup(page)
  api.expectUpload(red)
  await page.goto('/admin/new')
  const alert = page.getByRole('alert')

  const refusals: [ErrorCode, number, string, string?][] = [
    ['model_not_glb', 422, 'The file is not a GLB model.'],
    ['model_corrupted', 422, 'The file is damaged.'],
    ['model_external_reference', 422, 'refers to other files'],
    ['model_unsupported', 422, 'Apply the shape keys', 'Apply the shape keys'],
    ['validation_failed', 400, 'The upload was interrupted', 'The upload was interrupted'],
    ['payload_too_large', 413, 'larger than 90 MB'],
    ['too_many_requests', 429, 'still working on another model'],
    ['internal', 500, 'could not process the model'],
  ]
  for (const [code, status, text, message] of refusals) {
    api.overrides.set('POST /api/admin/models', refusal(status, code, message))
    await fileInput(page).setInputFiles(glbFile())
    await expect(alert).toContainText(text)
    await expect(fileInput(page)).toHaveAttribute('aria-invalid', 'true')
    await expect(fileInput(page)).toHaveAccessibleDescription(new RegExp(text))
  }

  // Отказ прокси, а не API: тела по контракту нет
  api.overrides.set('POST /api/admin/models', { status: 413, body: '<h1>Too large</h1>' })
  await fileInput(page).setInputFiles(glbFile())
  await expect(alert).toContainText('larger than 90 MB')
  for (const answer of [
    { status: 502, body: '<h1>Bad gateway</h1>' },
    { status: 201, body: '' },
    { status: 201, json: { id: 'no' } },
  ]) {
    api.overrides.set('POST /api/admin/models', answer)
    await fileInput(page).setInputFiles(glbFile())
    await expect(alert).toContainText('The connection was cut before the server finished.')
  }

  api.overrides.set('POST /api/admin/models', null)
  await fileInput(page).setInputFiles(glbFile())
  await expect(alert).toContainText('The connection was lost during the upload.')

  // Тот же файл уходит ещё раз без нового выбора
  api.overrides.delete('POST /api/admin/models')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('The model is on the server.')).toBeVisible()
  await expect(alert).toBeHidden()
  await expect(fileInput(page)).toBeFocused()
})

test('does not send a wrong file and takes a dropped one', async ({ page }) => {
  const { api, red } = await setup(page)
  api.expectUpload(red)
  await page.goto('/admin/new')
  const alert = page.getByRole('alert')

  await fileInput(page).setInputFiles(glbFile(undefined, 'mask.blend'))
  await expect(alert).toContainText('This is not a GLB file.')
  await fileInput(page).setInputFiles(glbFile(Buffer.alloc(0)))
  await expect(alert).toContainText('The file is empty.')
  const large = test.info().outputPath('large.glb')
  await writeFile(large, Buffer.alloc(MODEL_MAX_BYTES + 1))
  await fileInput(page).setInputFiles(large)
  await expect(alert).toContainText('larger than 90 MB')
  expect(api.requests).not.toContain('POST /api/admin/models')

  // Мимо формы: в пустое место сцены
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['glTF'], 'mask.glb'))
    return data
  })
  await page.locator('#stage').dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page.getByText('The model is on the server.')).toBeVisible()
})

test('shows the errors at the fields and moves the focus to the first one', async ({ page }) => {
  const { api, red } = await setup(page)
  api.expectUpload(red)
  await page.goto('/admin/new')

  await saveButton(page).click()
  await expect(titleInput(page)).toBeFocused()
  await expect(titleInput(page)).toHaveAccessibleDescription('Enter a title.')

  await titleInput(page).fill('x'.repeat(121))
  await page.keyboard.press('Enter')
  await expect(titleInput(page)).toHaveAccessibleDescription(/The limit is 120 characters/)

  await titleInput(page).fill('Fox')
  await expect(titleInput(page)).toHaveAttribute('aria-invalid', 'false')
  await saveButton(page).click()
  await expect(fileInput(page)).toBeFocused()
  await expect(fileInput(page)).toHaveAccessibleDescription(/Add a model file/)

  await fileInput(page).setInputFiles(glbFile(red.glb))
  await expect(page.getByText('The model is on the server.')).toBeVisible()
  await exact(page, 'Scale').fill('9')
  await saveButton(page).click()
  await expect(exact(page, 'Scale')).toBeFocused()
  await expect(exact(page, 'Scale')).toHaveAccessibleDescription('Enter a number from 0.25 to 4.')

  await page.getByRole('button', { name: 'Reset the fit' }).click()
  await expect(exact(page, 'Scale')).toHaveValue('1')
  await saveButton(page).click()
  await expect(page).toHaveURL('/admin')
  expect(api.showrooms[0]).toMatchObject({ title: 'Fox', fit: { scale: 1 } })
})

test('keeps the unsaved work when the session ends', async ({ page }) => {
  const { api, red, green } = await setup(page)
  const { id } = api.add(red)
  api.expectUpload(green)
  await page.goto(`/admin/${id}`)
  await titleInput(page).fill('Green fox')
  await fileInput(page).setInputFiles(glbFile(green.glb))
  await expect.poll(() => findColor(page, green.color)).not.toBeNull()
  await exact(page, 'Down – up').fill('12.5')

  api.isSignedIn = false
  await saveButton(page).click()

  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Your unsaved changes are kept')
  await expect(page.locator('canvas')).toBeHidden()
  await signIn(page)
  await expect(page).toHaveURL(`/admin/${id}`)
  await expect(titleInput(page)).toHaveValue('Green fox')
  await expect(exact(page, 'Down – up')).toHaveValue('12.5')
  await expect.poll(() => findColor(page, green.color)).not.toBeNull()

  await saveButton(page).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible()
  expect(api.showrooms[0]).toMatchObject({ title: 'Green fox', modelId: green.id, fit: { offset: [0, 12.5, 0] } })
})

test('does not send a file when the session has ended and sends it after signing in', async ({ page }) => {
  const { api, red } = await setup(page)
  api.expectUpload(red)
  await page.goto('/admin/new')
  await titleInput(page).fill('Fox')
  api.isSignedIn = false
  await fileInput(page).setInputFiles(glbFile(red.glb))
  await signIn(page)

  await expect(titleInput(page)).toHaveValue('Fox')
  await expect(page.getByRole('alert')).toContainText('The file was not uploaded')
  expect(api.requests).not.toContain('POST /api/admin/models')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('The model is on the server.')).toBeVisible()
})

test('asks before losing unsaved changes', async ({ page }) => {
  const { api, red } = await setup(page)
  const { id } = api.add(red)
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Red', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })

  // Без изменений не спрашивает
  await expect(titleInput(page)).toHaveValue('Red')
  await page.goBack()
  await expect(showroomList(page)).toBeVisible()
  await page.goForward()

  await titleInput(page).fill('Crimson')
  const back = page.getByRole('link', { name: 'Back to the list' })
  await back.click()
  await dialog.getByRole('button', { name: 'Stay' }).click()
  await expect(back).toBeFocused()
  await expect(titleInput(page)).toHaveValue('Crimson')

  await page.goBack()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(`/admin/${id}`)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await dialog.getByRole('button', { name: 'Stay' }).click()
  expect(api.isSignedIn).toBe(true)

  // Полная загрузка другой страницы: спрашивает сам браузер
  const asked: string[] = []
  page.once('dialog', (native) => {
    asked.push(native.type())
    void native.dismiss()
  })
  await page.getByRole('link', { name: 'View the site' }).click()
  await expect.poll(() => asked).toEqual(['beforeunload'])
  await expect(titleInput(page)).toHaveValue('Crimson')

  await back.click()
  await dialog.getByRole('button', { name: 'Leave' }).click()
  await expect(showroomList(page)).toBeVisible()
  await page.getByRole('link', { name: 'Red', exact: true }).click()
  await expect(titleInput(page)).toHaveValue('Red')
})

test('explains a failed list, showroom, deletion and preview, and recovers', async ({ page }) => {
  const { api, red } = await setup(page)
  const { id } = api.add(red)
  const alert = page.getByRole('alert')
  const retry = page.getByRole('button', { name: 'Try again' })

  api.overrides.set('GET /api/admin/showrooms', refusal(500, 'internal'))
  await page.goto('/admin')
  await expect(alert).toContainText('Could not load the showrooms.')
  api.overrides.clear()
  await retry.click()

  api.overrides.set(`DELETE /api/admin/showrooms/${id}`, null)
  await page.getByRole('button', { name: 'Delete “Red”' }).click()
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Delete' })
  await confirm.click()
  await expect(alert).toContainText('Could not reach the server.')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Escape')

  api.overrides.set(`GET /api/admin/showrooms/${id}`, refusal(500, 'internal'))
  await page.getByRole('link', { name: 'Red', exact: true }).click()
  await expect(alert).toContainText('Could not load the showroom.')
  api.overrides.clear()
  // Ссылка на модель успела истечь
  api.overrides.set(`GET /api/models/${red.id}`, refusal(403, 'link_expired'))
  await retry.click()
  await expect(alert).toContainText('Could not load the preview.')
  api.overrides.clear()
  await retry.click()
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()

  await page.goto('/admin/99999999-5555-4555-8555-555555555555')
  await expect(page.getByRole('heading', { name: 'Showroom not found' })).toBeVisible()
  await page.goto('/admin/one/two')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

test('works from the keyboard alone', async ({ page }) => {
  const { api, red } = await setup(page, { isSignedIn: false })
  api.expectUpload(red)
  const { keyboard } = page
  /** Идёт по странице клавишей Tab до элемента. */
  const tabTo = async (target: ReturnType<Page['locator']>) => {
    for (let i = 0; i < 40; i++) {
      await keyboard.press('Tab')
      if (await target.evaluate((node) => node === document.activeElement)) return
    }
    throw new Error(`Tab does not reach ${String(target)}`)
  }

  await page.goto('/admin')
  await expect(page.getByRole('textbox', { name: 'Login' })).toBeFocused()
  await keyboard.type('admin')
  await keyboard.press('Tab')
  await keyboard.type(PASSWORD)
  await keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Showrooms' })).toBeFocused()

  await tabTo(page.getByRole('link', { name: 'New showroom' }))
  await keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'New showroom' })).toBeFocused()
  await keyboard.press('Tab')
  await keyboard.type('Fox')
  await tabTo(fileInput(page))
  const chooser = page.waitForEvent('filechooser')
  await keyboard.press('Space')
  await (await chooser).setFiles(glbFile(red.glb))
  await expect(page.getByText('The model is on the server.')).toBeVisible()
  await tabTo(slider(page, 'Scale'))
  await keyboard.press('ArrowRight')
  await keyboard.press('Tab')
  await expect(exact(page, 'Scale')).toHaveValue('1.01')
  await keyboard.press('Enter')
  await expect(page).toHaveURL('/admin')
  expect(api.showrooms[0]).toMatchObject({ title: 'Fox', fit: { scale: 1.01 } })

  await tabTo(page.getByRole('button', { name: 'Delete “Fox”' }))
  await keyboard.press('Enter')
  const cancel = page.getByRole('dialog').getByRole('button', { name: 'Cancel' })
  await expect(cancel).toBeFocused()
  await keyboard.press('Tab')
  await keyboard.press('Enter')
  await expect(page.getByText('No showrooms yet.')).toBeVisible()
})

test('fits a phone without a sideways scroll and keeps the mask in sight', async ({ page }) => {
  const { api, red } = await setup(page, { isSignedIn: false })
  api.add(red, 'W'.repeat(120))
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto('/admin')
  await signIn(page)
  await expect(showroomList(page)).toBeVisible()
  await expectNoSideScroll(page)
  await page.getByRole('button', { name: 'Delete' }).click()
  await expectNoSideScroll(page)
  await page.keyboard.press('Escape')

  await showroomList(page).getByRole('link').click()
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
  await exact(page, 'Scale').fill('')
  await expectNoSideScroll(page)
  // Последний ползунок прокручен в форме, а маска по-прежнему на экране и целиком над ней
  await slider(page, 'Tilt').scrollIntoViewIfNeeded()
  await slider(page, 'Tilt').fill('10')
  const area = (await findColor(page, red.color))!
  expect(area.bottom).toBeLessThan((await page.getByRole('form').boundingBox())!.y / 844)

  await page.setViewportSize({ width: 844, height: 390 })
  await expectNoSideScroll(page)
  await expect.poll(async () => (await findColor(page, red.color))?.share ?? 0).toBeGreaterThan(0.01)
})

test('shows the same canvas only next to the form', async ({ page }) => {
  const { api, red } = await setup(page)
  api.add(red)
  await page.goto('/admin')
  await expect(showroomList(page)).toBeVisible()
  // Пока форму не открыли, сцена не нужна
  await expect(page.locator('canvas')).toHaveCount(0)

  await page.getByRole('link', { name: 'Red', exact: true }).click()
  await expect(page.locator('canvas')).toBeVisible()
  const canvas = await page.locator('canvas').elementHandle()
  await page.getByRole('link', { name: 'Back to the list' }).click()
  await expect(page.locator('canvas')).toBeHidden()

  // Маска прошлого шоурума в новую форму не попадает
  await page.getByRole('link', { name: 'New showroom' }).click()
  await expect(page.locator('canvas')).toBeVisible()
  expect(await page.locator('canvas').evaluate((node, before) => node === before, canvas)).toBe(true)
  await expect.poll(() => findColor(page, red.color)).toBeNull()
})

test('says when the panel did not load', async ({ page }) => {
  await setup(page)
  await page.route('**/assets/admin-app-*.js', (route) => route.abort())

  await page.goto('/admin')

  await expect(page.getByRole('alert')).toContainText('Could not open the page.')
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
})
