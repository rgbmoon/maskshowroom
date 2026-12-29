import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'

import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { AdminApi } from './admin-api'
import { fileInput, saveButton, titleInput } from './admin-page'
import { createMasks } from './masks'

/** Сюда ведёт прокси прод-сборки: перехват Playwright тело запроса по сети не отправляет, и прогресса с ним нет. */
const API_PORT = 3000

/** Больше буферов сокетов и прокси: пока сервер не читает, файл уходит не весь. */
const LARGE_FILE = Buffer.alloc(40 * 1024 * 1024, 1)

type Upload = { request: IncomingMessage; response: ServerResponse }

let server: Server
/** Загрузки, дошедшие до сервера. Тело сам сервер не читает. */
const uploads: Upload[] = []

/** Файл выбирается с диска: содержимое из памяти теста прошло бы через протокол отладки. */
const writeLargeFile = async (): Promise<string> => {
  const path = test.info().outputPath('mask.glb')
  await writeFile(path, LARGE_FILE)
  return path
}

const openForm = async (page: Page): Promise<AdminApi> => {
  const api = new AdminApi()
  api.isSignedIn = true
  await api.install(page, { exceptUpload: true })
  await page.goto('/admin/new')
  return api
}

const nextUpload = async (): Promise<Upload> => {
  await expect.poll(() => uploads.length).toBeGreaterThan(0)
  return uploads.shift()!
}

const readAll = async (request: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

test.beforeAll(async () => {
  server = createServer((request, response) => uploads.push({ request, response }))
  server.listen(API_PORT)
  await once(server, 'listening')
})

test.beforeEach(() => {
  uploads.length = 0
})

test.afterAll(() => {
  server.closeAllConnections()
  server.close()
})

test('shows how the file goes and then waits for the processing', async ({ page }) => {
  const [red] = await createMasks(page)
  const api = await openForm(page)

  await fileInput(page).setInputFiles(await writeLargeFile())
  const { request, response } = await nextUpload()
  const share = () =>
    page.getByRole('progressbar', { name: 'Upload' }).evaluate((bar: HTMLProgressElement) => bar.value)
  await expect.poll(share).toBeGreaterThan(0)
  expect(await share()).toBeLessThan(1)
  await titleInput(page).fill('Fox')
  await saveButton(page).click()
  await expect(page.getByRole('alert')).toContainText('Wait until the model is uploaded')

  const body = await readAll(request)
  expect(request.headers['content-type']).toBe('model/gltf-binary')
  expect(body.equals(LARGE_FILE)).toBe(true)
  await expect(page.getByRole('status').filter({ hasText: 'Processing the model…' })).toBeVisible()
  response.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify(api.store(red)))

  await expect(page.getByText('The model is on the server.')).toBeVisible()
  await expect(page.getByRole('alert')).toBeHidden()
})

// Оборванное соединение сервер замечает, только когда читает: поэтому после отмены чтение включается
test('cancels the upload on the wire and while leaving the page', async ({ page }) => {
  await openForm(page)

  await fileInput(page).setInputFiles(await writeLargeFile())
  const first = await nextUpload()
  const firstClosed = once(first.response, 'close')
  await page.getByRole('button', { name: 'Cancel the upload' }).click()
  first.request.resume()
  await firstClosed
  expect(first.request.complete).toBe(false)
  await expect(page.getByRole('progressbar')).toBeHidden()
  await expect(page.getByRole('alert')).toBeHidden()
  await expect(fileInput(page)).toBeFocused()

  await fileInput(page).setInputFiles(await writeLargeFile())
  const second = await nextUpload()
  const secondClosed = once(second.response, 'close')
  await page.getByRole('link', { name: 'Back to the list' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click()
  second.request.resume()
  await secondClosed
  expect(second.request.complete).toBe(false)
  await expect(page.getByRole('heading', { name: 'Showrooms' })).toBeVisible()
})

test('explains a connection that broke during the processing', async ({ page }) => {
  await openForm(page)

  await fileInput(page).setInputFiles(await writeLargeFile())
  const { request } = await nextUpload()
  await readAll(request)
  await expect(page.getByRole('status').filter({ hasText: 'Processing the model…' })).toBeVisible()
  request.socket.destroy()

  await expect(page.getByRole('alert')).toContainText('The connection was cut before the server finished.')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})
