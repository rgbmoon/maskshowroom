import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { CUTOUT_MAX_BYTES, PREVIEW_MAX_BYTES } from '@maskshowroom/contracts/constants'

import { AdminApi, refusal } from './admin-api'
import type { PictureKind } from './admin-api'
import { fileInput, glbFile, saveButton, showroomList, slider, titleInput } from './admin-page'
import { createMasks } from './masks'
import type { Mask } from './masks'
import { capture, decodePng, findColor } from './screen'
import type { Picture } from './screen'

const setup = async (page: Page) => {
  const [red, green] = await createMasks(page)
  const api = new AdminApi()
  api.isSignedIn = true
  await api.install(page)
  return { api, red, green }
}

const status = (page: Page) => page.getByRole('form').getByRole('status')
const takeButton = (page: Page) => page.getByRole('button', { name: 'Take new pictures' })
const retryButton = (page: Page) => page.getByRole('button', { name: 'Try again' })
const expectPicturesSent = (page: Page) =>
  expect(status(page).last()).toContainText('The new pictures are on the site.')

/** Последняя картинка, которую прислала панель. */
const pictureOf = (api: AdminApi, kind: PictureKind): Buffer => {
  const url = api.showrooms[0][`${kind}Url`]
  if (url === null) throw new Error(`No ${kind}`)
  return api.pictures.get(url)!
}

const pointOf = ({ width, height, data }: Picture, x: number, y: number): number[] => {
  const start = (Math.round(y * (height - 1)) * width + Math.round(x * (width - 1))) * 4
  return [...data.subarray(start, start + 4)]
}

/** Насколько цвет точки далёк от цвета маски: у маски без освещения он известен точно. */
const distanceTo = (color: readonly number[], point: number[]): number =>
  Math.max(...color.map((value, channel) => Math.abs(value - point[channel])))

/** Обе картинки по форме и содержанию такие, каких ждёт сайт, и на них именно эта маска. */
const expectPicturesOf = async (page: Page, api: AdminApi, { color }: Mask): Promise<void> => {
  const [previewFile, cutoutFile] = [pictureOf(api, 'preview'), pictureOf(api, 'cutout')]
  expect(previewFile.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]))
  expect(cutoutFile.subarray(1, 4).toString()).toBe('PNG')
  expect(previewFile.length).toBeLessThan(PREVIEW_MAX_BYTES)
  expect(cutoutFile.length).toBeLessThan(CUTOUT_MAX_BYTES)

  const preview = await decodePng(page, previewFile)
  expect([preview.width, preview.height]).toEqual([512, 512])
  expect(distanceTo(color, pointOf(preview, 0.5, 0.5))).toBeLessThan(8)
  for (const [x, y] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ]) {
    expect(distanceTo(color, pointOf(preview, x, y))).toBeGreaterThan(30)
  }
  // Не вверх ногами: сверху над маской стена, снизу под ней одежда
  const wall = pointOf(preview, 0.05, 0.05).slice(0, 3)
  expect(distanceTo(wall, pointOf(preview, 0.45, 0.02))).toBeLessThan(distanceTo(wall, pointOf(preview, 0.45, 0.98)))

  const cutout = await decodePng(page, cutoutFile)
  expect([cutout.width, cutout.height]).toEqual([256, 256])
  expect(pointOf(cutout, 0.5, 0.5)[3]).toBe(255)
  const [columns, rows] = [new Set<number>(), new Set<number>()]
  // `expect` на каждую точку шёл бы минуту
  let [edge, farthest] = [0, 0]
  for (let i = 0; i < 256 * 256; i++) {
    const point = [...cutout.data.subarray(i * 4, i * 4 + 4)]
    if (point[3] === 0) continue
    columns.add(i % 256)
    rows.add(Math.floor(i / 256))
    if (point[3] < 64) continue
    farthest = Math.max(farthest, distanceTo(color, point))
    if (point[3] < 255) edge += 1
  }
  // Край без каймы: и полупрозрачная точка — цвета маски
  expect(farthest).toBeLessThan(8)
  expect(edge).toBeGreaterThan(0)
  // Вокруг маски остаётся воздух, но немного: перспектива чуть увеличивает её переднюю сторону
  const share = Math.max(columns.size, rows.size) / 256
  expect(share).toBeGreaterThan(0.78)
  expect(share).toBeLessThan(0.95)
  expect(Math.min(...columns, ...rows)).toBeGreaterThan(0)
  expect(Math.max(...columns, ...rows)).toBeLessThan(255)
}

test('puts the pictures of a new mask on the site and shows them in the list', async ({ page }) => {
  const { api, red } = await setup(page)
  api.expectUpload(red)
  await page.goto('/admin/new')
  await titleInput(page).fill('Fox')
  await fileInput(page).setInputFiles(glbFile(red.glb))
  await expect(page.getByText('The model is on the server.')).toBeVisible()

  await saveButton(page).click()

  await expect(page).toHaveURL('/admin')
  // Рядом может ещё стоять «Loading the showrooms…»
  await expect(page.getByRole('status').filter({ hasText: '“Fox” is on the site.' })).toBeVisible()
  await expectPicturesOf(page, api, red)
  await expect(showroomList(page).locator('img')).toHaveAttribute('src', api.showrooms[0].previewUrl!)
  await expect(page.getByText('No pictures on the site.')).toBeHidden()
  // Форма не открывалась заново: маска скачана один раз
  expect(api.requests.filter((request) => request.startsWith('GET /api/models/'))).toHaveLength(1)
  expect(api.requests.filter((request) => request === `GET /api/admin/showrooms/${api.showrooms[0].id}`)).toEqual([])
})

test('changes nothing on the screen while it takes the pictures', async ({ page }) => {
  // Живая фигура шевелится и сама, а здесь важно, что кадр не меняет съёмка
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { api, red } = await setup(page)
  const { id } = api.add(red)
  await page.goto(`/admin/${id}`)
  await expect.poll(() => findColor(page, red.color)).not.toBeNull()
  // Вид далёк от стартового, а посадка ещё не сохранена
  await slider(page, 'Left – right').fill('40')
  await page.mouse.move(400, 300)
  await page.mouse.down()
  await page.mouse.move(520, 260, { steps: 4 })
  await page.waitForTimeout(300)
  await page.mouse.up()
  await page.mouse.wheel(0, -120)
  const sizeOf = () => page.locator('canvas').evaluate(({ width, height }: HTMLCanvasElement) => [width, height])
  const isSame = (a: Picture, b: Picture) => Buffer.compare(a.data, b.data) === 0
  let before = await capture(page)
  await expect
    .poll(async () => {
      const previous = before
      before = await capture(page)
      return isSame(previous, before)
    })
    .toBe(true)
  const size = await sizeOf()

  await takeButton(page).click()
  for (;;) {
    const isSent = (await status(page).last().textContent()) === 'Not saved yet.' && api.pictures.size === 2
    expect(isSame(before, await capture(page))).toBe(true)
    expect(await sizeOf()).toEqual(size)
    if (isSent) break
  }

  // На картинках — то, что сохранено: маска посередине
  await expectPicturesOf(page, api, red)
})

test('takes them again after a new fit, but not after a new title', async ({ page }) => {
  const { api, red } = await setup(page)
  const { id } = api.add(red)
  await page.goto(`/admin/${id}`)
  await expect(page.getByText('The site has no pictures of this mask yet.')).toBeVisible()
  await takeButton(page).click()
  await expectPicturesSent(page)
  await expect(page.getByRole('region', { name: 'Pictures' }).locator('img')).toHaveCount(2)
  const first = pictureOf(api, 'preview')

  await titleInput(page).fill('Fox')
  await saveButton(page).click()
  await expect(status(page).last()).toContainText('Saved.')
  expect(api.pictures.size).toBe(2)

  await slider(page, 'Scale').fill('0.6')
  await saveButton(page).click()
  await expect.poll(() => api.pictures.size).toBe(4)
  await expectPicturesSent(page)
  expect(pictureOf(api, 'preview').equals(first)).toBe(false)
})

test('takes the full mask while the copy for phones is on the stage', async ({ page }) => {
  const { api, red, green } = await setup(page)
  const { id } = api.add(red, 'Red', { light: green })
  await page.goto(`/admin/${id}`)
  await page.locator('label', { hasText: 'Phone' }).click()
  await expect(page.getByRole('radio', { name: 'Phone' })).toBeChecked()
  await expect.poll(() => findColor(page, green.color)).not.toBeNull()

  await takeButton(page).click()
  await expectPicturesSent(page)

  await expectPicturesOf(page, api, red)
  expect(await findColor(page, green.color)).not.toBeNull()
  expect(await findColor(page, red.color)).toBeNull()
})

test('keeps a new showroom when the pictures did not reach the server and sends them again', async ({ page }) => {
  const { api, red } = await setup(page)
  api.expectUpload(red)
  api.overrides.set(`PUT /api/admin/models/${red.id}/cutout`, refusal(500, 'internal'))
  await page.goto('/admin/new')
  await titleInput(page).fill('Fox')
  await fileInput(page).setInputFiles(glbFile(red.glb))
  await expect(page.getByText('The model is on the server.')).toBeVisible()
  await saveButton(page).click()

  await expect(page.getByRole('alert')).toContainText('its new pictures did not reach the site')
  const [{ id }] = api.showrooms
  // Перезагрузка откроет сохранённое, а не пустую форму
  await expect(page).toHaveURL(`/admin/${id}`)
  await expect(titleInput(page)).toHaveValue('Fox')
  const sent = pictureOf(api, 'preview')

  api.overrides.clear()
  await retryButton(page).click()
  await expect(status(page).last()).toBeFocused()
  await expectPicturesSent(page)
  await expect(page.getByRole('alert')).toBeHidden()
  // Ушли те же снимки, а не новые
  expect(pictureOf(api, 'preview').equals(sent)).toBe(true)
  await expectPicturesOf(page, api, red)
})

test('saves without a preview and takes the pictures when it loads', async ({ page }) => {
  const { api, red } = await setup(page)
  const { id } = api.add(red)
  api.overrides.set(`GET /api/models/${red.id}`, refusal(500, 'internal'))
  await page.goto(`/admin/${id}`)
  await titleInput(page).fill('Fox')
  await saveButton(page).click()
  const problem = page.getByRole('form').getByRole('alert')
  await expect(problem).toContainText('the preview did not load')
  expect(api.showrooms[0].title).toBe('Fox')

  api.overrides.clear()
  await page.getByRole('form').getByRole('button', { name: 'Try again' }).click()
  await expectPicturesSent(page)
  await expect(problem).toBeHidden()
  await expectPicturesOf(page, api, red)
})

test('saves without WebGL, says what to do and marks the mask in the list', async ({ page }) => {
  const { api, red } = await setup(page)
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  api.expectUpload(red)
  await page.goto('/admin/new')
  await titleInput(page).fill('Fox')
  await fileInput(page).setInputFiles(glbFile(red.glb))
  await expect(page.getByText('The model is on the server.')).toBeVisible()
  await saveButton(page).click()

  const problem = page.getByRole('form').getByRole('alert')
  await expect(problem).toContainText('The mask is saved, but there are no new pictures of it: 3D does not work here.')
  await expect(problem).toContainText('open it in another browser')
  expect(api.showrooms[0]).toMatchObject({ title: 'Fox', previewUrl: null })

  await page.getByRole('link', { name: 'Back to the list' }).click()
  await expect(showroomList(page)).toContainText('No pictures on the site. Open the mask to take them.')
})

test('asks before leaving while the pictures are on their way', async ({ page }) => {
  const { api, red } = await setup(page)
  const { id } = api.add(red)
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(`**/api/admin/models/${red.id}/preview`, async (route) => {
    await held
    await route.fallback()
  })
  await page.goto(`/admin/${id}`)
  await takeButton(page).click()
  await expect(status(page).last()).toHaveText('Taking the pictures…')
  await expect(takeButton(page)).toHaveAttribute('aria-disabled', 'true')

  await page.getByRole('link', { name: 'Back to the list' }).click()
  const dialog = page.getByRole('dialog', { name: 'Leave without the pictures?' })
  await dialog.getByRole('button', { name: 'Stay' }).click()
  await expect(page).toHaveURL(`/admin/${id}`)

  release()
  await expectPicturesSent(page)
  await page.getByRole('link', { name: 'Back to the list' }).click()
  await expect(showroomList(page)).toBeVisible()
})
