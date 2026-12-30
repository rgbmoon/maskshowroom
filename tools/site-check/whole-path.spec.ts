// Путь маски на сайте, собранном как для сервера. Шаги идут по порядку и продолжают друг друга: упал один — остальные не
// запускаются. Запросов на каждый адрес уходит намного меньше, чем разрешают лимиты сайта.

import { createHash } from 'node:crypto'
import { copyFile, readFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'

import { devices, expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import sharp from 'sharp'

import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'
import { showroomListSchema, showroomSchema } from '@maskshowroom/contracts/showrooms'
import type { Showroom, ShowroomSummary } from '@maskshowroom/contracts/showrooms'

import { unpackGlb } from '../../apps/api/tests/fixtures/glb'
import { fileInput, glbFile, saveButton, showroomList, titleInput } from '../../apps/web/e2e/admin-page'
import { expectMaskReady, maskButton, maskHeading } from '../../apps/web/e2e/masks'

import { createHeavyMask, createOrdinaryMask } from './masks'
import type { Mask } from './masks'
import { ADMIN, SITE } from './settings.mjs'
import { expectMaskOnStage, modelHash, openVisitor, showsMask } from './visitor'
import type { Visitor } from './visitor'

test.describe.configure({ mode: 'serial' })

const API_LOG = '/journal/api.log'
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

const fox = createOrdinaryMask('Fox', [200, 60, 40])
const oni = createHeavyMask('Oni', [40, 140, 70])
const newFox = createOrdinaryMask('Fox', [50, 80, 190])

const visitors: Visitor[] = []
let admin: Visitor
let guest: Visitor
let sessionCookie = ''
/** Каким «Fox» был до замены. */
let oldFox: Showroom

test.beforeAll(async ({ browser }) => {
  admin = await openVisitor(browser)
  guest = await openVisitor(browser)
  visitors.push(admin, guest)
})

// eslint-disable-next-line no-empty-pattern -- Playwright требует здесь именно разбор объекта
test.afterEach(async ({}, info) => {
  // Проверяем после каждого шага: видно, на каком именно случилось
  const problems = visitors.flatMap((visitor) => visitor.problems.splice(0))

  if (problems.length > 0 || info.status !== info.expectedStatus) {
    await copyFile(API_LOG, info.outputPath('api.log'))
    for (const [index, { page }] of visitors.entries()) {
      await page.screenshot({ path: info.outputPath(`page-${index + 1}.png`) })
    }
  }
  expect(problems).toEqual([])
})

/** Публичный список масок, как его видит посетитель. */
const readCatalog = async (): Promise<ShowroomSummary[]> => {
  const response = await guest.context.request.get('/api/showrooms')
  expect(response.status()).toBe(200)
  return showroomListSchema.parse(await response.json()).items
}

const readShowroom = async ({ title }: Mask): Promise<Showroom> => {
  const item = (await readCatalog()).find((entry) => entry.title === title)
  const response = await guest.context.request.get(`/api/showrooms/${item?.id}`)
  expect(response.status()).toBe(200)
  return showroomSchema.parse(await response.json())
}

/** Скачивает модель по ссылке и считает треугольники самой маски, без копии для тени. */
const readModel = async (url: string) => {
  const response = await guest.context.request.get(url)
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toMatch(/^private, /)
  const body = await response.body()
  expect(createHash('sha256').update(body).digest('hex')).toBe(modelHash(url))

  const { json } = unpackGlb(body)
  const nodes = json.nodes ?? []
  const triangles = nodes
    .filter(({ mesh, name }) => mesh !== undefined && name !== SHADOW_NODE_NAME)
    .flatMap(({ mesh }) => json.meshes![mesh!].primitives)
    .reduce((sum, { indices }) => sum + json.accessors![indices!].count / 3, 0)

  return { triangles, hasShadow: nodes.some(({ name }) => name === SHADOW_NODE_NAME) }
}

/** Обе картинки маски на сервере, нужного вида, и на них именно она. */
const expectPictures = async (mask: Mask): Promise<void> => {
  const { previewUrl, cutoutUrl } = await readShowroom(mask)
  for (const [url, format, side] of [
    [previewUrl, 'jpeg', 512],
    [cutoutUrl, 'png', 256],
  ] as const) {
    if (url === null) throw new Error(`У маски «${mask.title}» нет картинки ${format}`)
    const response = await guest.context.request.get(url)
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toBe(`image/${format}`)
    const image = await response.body()
    expect(await sharp(image).metadata()).toMatchObject({ format, width: side, height: side })
    expect(await showsMask(image, mask)).toBe(true)
  }
}

const reportRow = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) })

const uploadMask = async (page: Page, { glb }: Mask): Promise<void> => {
  await fileInput(page).setInputFiles(glbFile(glb))
  // Обработка тяжёлой маски идёт десятки секунд
  await expect(page.getByText('The model is on the server.')).toBeVisible({ timeout: 90_000 })
}

/** Сообщение панели. Рядом с ним на миг бывает второе такое же место: «список грузится». */
const expectNotice = (page: Page, text: string): Promise<void> =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible()

const expectOnSite = async (page: Page, { title }: Mask): Promise<void> => {
  await saveButton(page).click()
  // Список открывается, только когда обе картинки уже на сервере
  await expect(page).toHaveURL('/admin', { timeout: 60_000 })
  await expectNotice(page, `“${title}” is on the site.`)
  const row = showroomList(page).getByRole('listitem').filter({ hasText: title })
  await expect.poll(() => row.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(512)
  await expect(row).not.toContainText('No pictures on the site.')
}

const deleteShowroom = async (page: Page, { title }: Mask): Promise<void> => {
  await page.getByRole('button', { name: `Delete “${title}”` }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expectNotice(page, `“${title}” was deleted.`)
}

test('сайт отвечает по HTTPS, и масок на нём ещё нет', async () => {
  const { request } = guest.context
  await expect(async () => expect((await request.get('/')).status()).toBe(200)).toPass({ timeout: 30_000 })

  const plain = await request.get(SITE.replace('https:', 'http:'), { maxRedirects: 0 })
  expect(plain.status()).toBe(308)
  expect(plain.headers().location).toBe(`${SITE}/`)

  const home = await request.get('/')
  const headers = home.headers()
  expect(headers['strict-transport-security']).toBeTruthy()
  expect(headers['content-security-policy']).toContain("default-src 'none'")

  // Домен в карточку ссылки подставляет сервер
  const card = `${SITE}/social.jpg`
  expect(await home.text()).toContain(`<meta property="og:image" content="${card}" />`)
  const picture = await request.get(card)
  expect(picture.status()).toBe(200)
  expect(picture.headers()['content-type']).toBe('image/jpeg')

  expect(await readCatalog(), 'сайт остался с прошлого раза: docker compose -f tools/site-check.yaml down').toEqual([])
  await guest.page.goto('/')
  await expect(guest.page.getByText('Nothing on the wall yet')).toBeVisible()
})

test('чужому панель отвечает отказом', async () => {
  const { page } = admin
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/login/)

  for (const [method, path] of [
    ['GET', 'showrooms'],
    ['POST', 'showrooms'],
    ['PATCH', `showrooms/${UNKNOWN_ID}`],
    ['DELETE', `showrooms/${UNKNOWN_ID}`],
    ['POST', 'models'],
    ['PUT', `models/${UNKNOWN_ID}/preview`],
    ['GET', 'no-such-page'],
  ]) {
    const response = await guest.context.request.fetch(`/api/admin/${path}`, {
      method,
      // Иначе отказ был бы из-за чужого сайта, а не из-за входа
      headers: { Origin: SITE },
    })
    expect(response.status(), `${method} ${path}`).toBe(401)
  }
})

test('администратор входит', async () => {
  const { page, context } = admin
  await page.getByRole('textbox', { name: 'Login' }).fill(ADMIN.login)
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('No showrooms yet. Add the first one.')).toBeVisible()

  const [cookie, ...others] = await context.cookies()
  expect(others).toEqual([])
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' })
  sessionCookie = `${cookie.name}=${cookie.value}`
})

test('обычная маска: загрузка, отчёт, предпросмотр, картинки', async () => {
  const { page } = admin
  await page.getByRole('link', { name: 'New showroom' }).click()
  await titleInput(page).fill(fox.title)
  await uploadMask(page, fox)
  await expect(reportRow(page, 'Computers')).toContainText('All good')
  await expect(reportRow(page, 'Phones')).toContainText('The mask is light enough.')
  await expectMaskOnStage(page, fox)

  await expectOnSite(page, fox)
  await expectPictures(fox)
})

test('тяжёлая маска: лёгкая версия и копия для тени', async () => {
  const { page, models } = admin
  await page.getByRole('link', { name: 'New showroom' }).click()
  await titleInput(page).fill(oni.title)
  await uploadMask(page, oni)
  await expect(reportRow(page, 'Phones')).toContainText('we made a lighter copy')
  await expectMaskOnStage(page, oni)
  const full = models.at(-1)

  await page.locator('label', { hasText: 'Phone' }).click()
  await expect.poll(() => models.at(-1)).not.toBe(full)
  await expectMaskOnStage(page, oni)

  await expectOnSite(page, oni)
  await expectPictures(oni)

  const { model, lightModel } = await readShowroom(oni)
  expect(modelHash(model.url)).toBe(full)
  const [whole, light] = [await readModel(model.url), await readModel(lightModel!.url)]
  expect(whole.triangles).toBeGreaterThan(60_000)
  expect(light.triangles).toBeLessThanOrEqual(60_000)
  expect([whole.hasShadow, light.hasShadow]).toEqual([true, true])
})

test('посетитель на компьютере открывает список и маску', async () => {
  const { page, models } = guest
  await page.goto('/')
  const pictures = page.getByRole('list', { name: 'Masks' }).locator('img')
  await expect(pictures).toHaveCount(2)
  for (const picture of await pictures.all()) {
    await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(512)
  }

  await maskButton(page, oni.title).click()
  await expect(maskHeading(page, oni.title)).toBeVisible()
  await expectMaskReady(page)
  await expectMaskOnStage(page, oni)
  expect(models).toEqual([modelHash((await readShowroom(oni)).model.url)])
})

test('на телефон приходит лёгкая версия', async ({ browser }) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7']
  const phone = await openVisitor(browser, { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch })
  visitors.push(phone)
  const { id, lightModel } = await readShowroom(oni)
  await phone.page.goto(`/masks/${id}`)
  await expectMaskReady(phone.page)
  await expectMaskOnStage(phone.page, oni)
  expect(phone.models).toEqual([modelHash(lightModel!.url)])
})

test('маску заменили: посетитель получает новую', async () => {
  const { page } = admin
  oldFox = await readShowroom(fox)
  await showroomList(page).getByRole('link', { name: fox.title }).click()
  await expect(titleInput(page)).toHaveValue(fox.title)
  await uploadMask(page, newFox)
  await expectMaskOnStage(page, newFox)
  await saveButton(page).click()
  await expect(page.getByText('The new pictures are on the site.')).toBeVisible({ timeout: 60_000 })

  const current = await readShowroom(newFox)
  expect(current.id).toBe(oldFox.id)
  const oldHashes = [oldFox.model.url, oldFox.previewUrl!, oldFox.cutoutUrl!].map((url) => /[0-9a-f]{64}/.exec(url)![0])
  const answers = JSON.stringify([current, await readCatalog()])
  expect(oldHashes.filter((hash) => answers.includes(hash))).toEqual([])
  await expectPictures(newFox)

  // Ссылку на другую модель или на другой срок из выданной не сделать
  const link = new URL(current.model.url, SITE)
  const later = new URL(link)
  later.searchParams.set('expires', String(Number(link.searchParams.get('expires')) + 3600))
  const other = new URL(oldFox.model.url, link)
  other.search = link.search
  other.searchParams.set('signature', 'A'.repeat(link.searchParams.get('signature')!.length))
  for (const forged of [later, other]) {
    expect((await guest.context.request.get(forged.href)).status()).toBe(403)
  }

  guest.models.length = 0
  await guest.page.goto(`/masks/${current.id}`)
  await expectMaskReady(guest.page)
  await expectMaskOnStage(guest.page, newFox)
  expect(guest.models).toEqual([modelHash(current.model.url)])
})

test('шоурумы удалены: на сайте пусто', async () => {
  const { page } = admin
  await page.getByRole('link', { name: 'Back to the list' }).click()
  await deleteShowroom(page, oni)
  await deleteShowroom(page, newFox)
  await expect(page.getByText('No showrooms yet. Add the first one.')).toBeVisible()

  expect(await readCatalog()).toEqual([])
  // Новую ссылку на модель взять больше неоткуда
  expect((await guest.context.request.get(`/api/showrooms/${oldFox.id}`)).status()).toBe(404)
  await guest.page.goto('/')
  await expect(guest.page.getByText('Nothing on the wall yet')).toBeVisible()
  await guest.page.goto(`/masks/${oldFox.id}`)
  await expect(guest.page.getByRole('heading', { name: 'Mask not found' })).toBeVisible()
})

test('после выхода панель закрыта, и прежний вход не действует', async () => {
  const { page } = admin
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()

  const response = await guest.context.request.get('/api/admin/showrooms', { headers: { Cookie: sessionCookie } })
  expect(response.status()).toBe(401)
})

test('нарушение политики и ошибка в консоли не прошли бы незамеченными', async () => {
  const { page, problems } = guest
  await page.goto('/terms')
  await page.evaluate(() => {
    const script = document.createElement('script')
    script.textContent = 'document.title = "hacked"'
    document.body.append(script)
  })
  await expect.poll(() => problems.filter((text) => text.startsWith('политика: /terms script-src'))).toHaveLength(1)
  await expect.poll(() => problems.filter((text) => text.startsWith('консоль: '))).toHaveLength(1)
  await expect(page).not.toHaveTitle('hacked')
  problems.length = 0
})

test('в журнале API нет пароля, входа и адресов', async () => {
  const log = await readFile(API_LOG, 'utf8')
  expect(log).toContain('Nest application successfully started')
  const addresses = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter(({ internal }) => !internal)
    .map(({ address }) => address)
  expect(addresses).not.toEqual([])
  const secrets = [ADMIN.password, sessionCookie, sessionCookie.split('=')[1], ...addresses]
  expect(secrets.filter((secret) => log.includes(secret)).length).toBe(0)
})
