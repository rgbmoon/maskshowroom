import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import type { ClientRequest, IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { json } from 'node:stream/consumers'

import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { models, showrooms } from '#src/db/schema'
import { ModelsService } from '#src/models/models.service'
import { MODEL_CONTENT_TYPE, MODEL_MAX_BYTES, PREVIEW_MAX_BYTES } from '@maskshowroom/contracts/constants'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'
import { uploadedCutoutSchema, uploadedModelSchema, uploadedPreviewSchema } from '@maskshowroom/contracts/models'
import { adminShowroomSchema, showroomListSchema, showroomSchema } from '@maskshowroom/contracts/showrooms'

import { createMarkedJpeg, createPng } from '../fixtures/images'
import type { Color } from '../fixtures/images'
import { createMask, createNoise } from '../fixtures/masks'

import { createTestApp } from './test-app'
import type { TestApp } from './test-app'

const UNKNOWN_ID = '33333333-3333-4333-8333-333333333333'
const HOUR_MS = 60 * 60 * 1000
const MARKER = 'AUTHOR-MARKER'
/** Чуть тяжелее, чем годится телефону. */
const HEAVY_MASK = createMask({ cells: 180 })

const sha256Of = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const createPreview = async (color: Color = [200, 100, 50]): Promise<Uint8Array> =>
  sharp(await createPng({ pixel: () => color }))
    .jpeg()
    .toBuffer()

const createCutout = (): Promise<Uint8Array> => createPng({ pixel: (x) => [200, 100, 50, x < 8 ? 0 : 255] })

describe('модели', () => {
  let api: TestApp
  let cookie: string
  let shift = 0
  let visitor = 0

  const send = (path: string, body: Uint8Array, method = 'POST') =>
    api.request(`/api/admin/models${path}`, { method, body, cookie, headers: { 'Content-Type': MODEL_CONTENT_TYPE } })

  const upload = async (mask = createMask()) => {
    const response = await send('', mask.build())

    expect(response.status).toBe(201)

    return uploadedModelSchema.parse(await response.json())
  }

  /** Запрос посетителя. У каждого свой адрес: лимит проверяет отдельный тест. */
  const visit = (path: string) => {
    visitor += 1
    return api.request(path, { origin: null, headers: { 'X-Forwarded-For': `198.51.100.${visitor}` } })
  }

  const errorOf = async (response: Response) => ({
    status: response.status,
    code: apiErrorSchema.parse(await response.json()).code,
  })

  const filesIn = async (directory: 'models' | 'images'): Promise<string[]> => {
    await mkdir(join(api.storageDir, directory), { recursive: true })
    return readdir(join(api.storageDir, directory))
  }

  /** Загрузка, которой тест управляет сам: заголовки и тело уходят порознь. */
  const openUpload = (headers: Record<string, string | number>): ClientRequest => {
    const client = httpRequest(`${api.url}/api/admin/models`, {
      method: 'POST',
      headers: { Origin: api.url, Cookie: cookie, 'Content-Type': MODEL_CONTENT_TYPE, ...headers },
    })
    client.on('error', () => undefined)
    client.flushHeaders()
    return client
  }

  const resultOf = async (client: ClientRequest) => {
    const [response] = (await once(client, 'response')) as [IncomingMessage]
    return { status: response.statusCode, code: apiErrorSchema.parse(await json(response)).code }
  }

  beforeAll(async () => {
    api = await createTestApp({ now: () => Date.now() + shift })
    await api.createAdmin()
    cookie = await api.login()
  })

  beforeEach(async () => {
    shift = 0
    await api.database.db.delete(showrooms)
    await api.database.db.delete(models)
    await rm(api.storageDir, { recursive: true, force: true })
  })

  afterAll(() => api?.close())

  it('загрузка → шоурум → ссылка → файл: байты совпадают с хэшем', async () => {
    const uploaded = await upload()
    const created = await api.request('/api/admin/showrooms', {
      method: 'POST',
      cookie,
      body: { title: 'Mask', modelId: uploaded.id },
    })
    const { id, roomColor } = adminShowroomSchema.parse(await created.json())
    const { model } = showroomSchema.parse(await (await visit(`/api/showrooms/${id}`)).json())
    const response = await visit(model.url)
    const bytes = new Uint8Array(await response.arrayBuffer())

    expect(response.status).toBe(200)
    expect(roomColor).toBe(uploaded.roomColor)
    expect(model.url).toBe(uploaded.model.url)
    expect(model.url).toContain(sha256Of(bytes))
    expect(bytes.byteLength).toBe(model.sizeBytes)
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': MODEL_CONTENT_TYPE,
      'content-length': String(model.sizeBytes),
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
    })

    const [, maxAge] = /^private, max-age=(\d+)$/.exec(response.headers.get('cache-control') ?? '') ?? []

    expect(Number(maxAge)).toBeGreaterThan(0)
    expect(Number(maxAge) * 1000).toBeLessThanOrEqual(Date.parse(model.expiresAt) - Date.now() + 1000)
  })

  it('у тяжёлой маски появляется лёгкая версия под своей подписанной ссылкой', async () => {
    const uploaded = await upload(HEAVY_MASK)
    const created = await api.request('/api/admin/showrooms', {
      method: 'POST',
      cookie,
      body: { title: 'Mask', modelId: uploaded.id },
    })
    const { id, report } = adminShowroomSchema.parse(await created.json())
    const { model, lightModel } = showroomSchema.parse(await (await visit(`/api/showrooms/${id}`)).json())
    const response = await visit(lightModel!.url)
    const bytes = new Uint8Array(await response.arrayBuffer())

    expect(response.status).toBe(200)
    expect(lightModel!.url).toContain(sha256Of(bytes))
    expect(lightModel!.sizeBytes).toBe(bytes.byteLength)
    expect(report).toEqual(uploaded.report)
    expect(report).toMatchObject({
      triangles: 180 ** 2 * 2,
      sizeBytes: model.sizeBytes,
      light: { status: 'made', sizeBytes: bytes.byteLength },
    })

    const [path, query] = lightModel!.url.split('?')
    const [, fullQuery] = model.url.split('?')
    for (const link of [path, `${path}?${fullQuery}`, `${path}?${query.replace(/signature=.*/, 'signature=x')}`]) {
      expect(await errorOf(await visit(link)), link).toEqual({ status: 403, code: 'link_invalid' })
    }

    shift = 2 * HOUR_MS
    expect(await errorOf(await visit(lightModel!.url))).toEqual({ status: 403, code: 'link_expired' })
  })

  it('лёгкой маске и той, что не удалось облегчить, второй файл не сохраняется', async () => {
    expect(await upload()).toMatchObject({ lightModel: null, report: { light: { status: 'not_needed' } } })
    expect(await filesIn('models')).toHaveLength(1)

    expect(await upload(createMask({ surface: createNoise(250) }))).toMatchObject({
      lightModel: null,
      report: { light: { status: 'failed' } },
    })
    expect(await filesIn('models')).toHaveLength(2)
  })

  it('повторная загрузка дополняет старую запись лёгкой версией и отчётом', async () => {
    const { id, lightModel, report } = await upload(HEAVY_MASK)
    // Запись того времени, когда лёгких версий не было
    await api.database.db.update(models).set({ lightSha256: null, lightSizeBytes: null, report: null })
    expect(await errorOf(await visit(lightModel!.url))).toEqual({ status: 404, code: 'not_found' })

    expect(await upload(HEAVY_MASK)).toMatchObject({ id, lightModel: { url: lightModel!.url }, report })
    expect(await api.database.db.$count(models)).toBe(1)
    expect((await visit(lightModel!.url)).status).toBe(200)
  })

  it('без верной подписи ответ одинаков для настоящей и выдуманной модели', async () => {
    const { model } = await upload()
    const [path, query] = model.url.split('?')
    const unknown = `/api/models/${'0'.repeat(64)}`
    const longer = query.replace(/expires=(\d+)/, (_match, expires) => `expires=${Number(expires) + 3600}`)
    const forged = query.replace(/signature=.*/, `signature=${'A'.repeat(43)}`)

    for (const suffix of ['', `?${longer}`, `?${forged}`, '?expires=0', '?expires=1&signature=short']) {
      for (const target of [path, unknown]) {
        expect(await errorOf(await visit(`${target}${suffix}`)), `${target}${suffix}`).toEqual({
          status: 403,
          code: 'link_invalid',
        })
      }
    }
    // Подпись настоящей модели к другому хэшу не подходит
    expect(await errorOf(await visit(`${unknown}?${query}`))).toEqual({ status: 403, code: 'link_invalid' })
  })

  it('истёкшая ссылка не открывается, даже если модели уже нет', async () => {
    const { model } = await upload()

    shift = 2 * HOUR_MS
    expect(await errorOf(await visit(model.url))).toEqual({ status: 403, code: 'link_expired' })

    await api.database.db.delete(models)
    expect(await errorOf(await visit(model.url))).toEqual({ status: 403, code: 'link_expired' })

    // Файл ещё на диске, но записи нет: по верной ссылке он не отдаётся
    shift = 0
    expect(await errorOf(await visit(model.url))).toEqual({ status: 404, code: 'not_found' })
  })

  it('повторная загрузка возвращает ту же запись и чинит пропавший файл', async () => {
    const first = await upload()

    await rm(join(api.storageDir, 'models'), { recursive: true })
    const second = await upload()

    expect(second.id).toBe(first.id)
    expect(await api.database.db.$count(models)).toBe(1)
    expect((await visit(second.model.url)).status).toBe(200)
  })

  it('отказ обработки не оставляет ни записи, ни файла', async () => {
    const truncated = createMask().build().slice(0, -8)

    expect(await errorOf(await send('', Buffer.from('not a model')))).toEqual({ status: 422, code: 'model_not_glb' })
    expect(await errorOf(await send('', truncated))).toEqual({ status: 422, code: 'model_corrupted' })
    // JSON приложение разбирает раньше: тело к этому времени уже прочитано
    const parsed = await api.request('/api/admin/models', { method: 'POST', cookie, body: {} })
    expect(await errorOf(parsed)).toEqual({ status: 422, code: 'model_not_glb' })

    expect(await api.database.db.$count(models)).toBe(0)
    expect(await filesIn('models')).toEqual([])
  })

  it('тело больше предела отклоняется и по заголовку, и по факту', async () => {
    const honest = openUpload({ 'Content-Length': MODEL_MAX_BYTES + 1 })
    expect(await resultOf(honest)).toEqual({ status: 413, code: 'payload_too_large' })
    honest.destroy()

    // Без длины сервер узнаёт о превышении только при чтении
    const chunked = openUpload({ 'Transfer-Encoding': 'chunked' })
    const result = resultOf(chunked)
    const chunk = Buffer.alloc(1024 * 1024)
    for (let sent = 0; sent <= MODEL_MAX_BYTES; sent += chunk.byteLength) {
      if (!chunked.write(chunk)) await once(chunked, 'drain')
    }
    expect(await result).toEqual({ status: 413, code: 'payload_too_large' })
    chunked.destroy()

    await upload()
  })

  it('вторая загрузка сразу получает отказ, а обрыв первой освобождает место', async () => {
    const mask = createMask().build()
    // Место занимается в самом вызове: пробный запрос вместо этого мог бы занять его сам
    const started = vi.spyOn(api.app.get(ModelsService), 'upload')
    const first = openUpload({ 'Content-Length': mask.byteLength })

    first.write(mask.subarray(0, 100))
    await expect.poll(() => started.mock.calls.length).toBe(1)
    expect(await errorOf(await send('', mask))).toEqual({ status: 429, code: 'too_many_requests' })

    first.destroy()
    await expect.poll(async () => (await send('', mask)).status, { timeout: 5000 }).toBe(201)
  })

  it('миниатюра и вырезка доходят до каталога и отдаются с долгим кэшем', async () => {
    const { id } = await upload()
    const jpeg = await createMarkedJpeg(MARKER, { pixel: () => [200, 100, 50] })
    const preview = await send(`/${id}/preview`, jpeg, 'PUT')
    const cutout = await send(`/${id}/cutout`, await createCutout(), 'PUT')

    expect([preview.status, cutout.status]).toEqual([200, 200])

    const { previewUrl } = uploadedPreviewSchema.parse(await preview.json())
    const { cutoutUrl } = uploadedCutoutSchema.parse(await cutout.json())

    await api.database.db.insert(showrooms).values({ title: 'Mask', modelId: id })
    const { items } = showroomListSchema.parse(await (await visit('/api/showrooms')).json())
    expect(items[0]).toMatchObject({ previewUrl, cutoutUrl })

    for (const [url, contentType] of [
      [previewUrl, 'image/jpeg'],
      [cutoutUrl, 'image/png'],
    ]) {
      const response = await visit(url)
      const bytes = Buffer.from(await response.arrayBuffer())

      expect(response.status).toBe(200)
      expect(url).toBe(`/api/previews/${sha256Of(bytes)}`)
      expect(bytes.includes(MARKER)).toBe(false)
      expect(Object.fromEntries(response.headers)).toMatchObject({
        'content-type': contentType,
        'content-length': String(bytes.byteLength),
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      })
    }
  })

  it('негодная картинка отклоняется, а прежняя остаётся', async () => {
    const { id } = await upload()
    const { previewUrl } = uploadedPreviewSchema.parse(
      await (await send(`/${id}/preview`, await createPreview(), 'PUT')).json()
    )

    // Заголовок говорит «JPEG», а внутри PNG
    const disguised = await api.request(`/api/admin/models/${id}/preview`, {
      method: 'PUT',
      cookie,
      body: await createCutout(),
      headers: { 'Content-Type': 'image/jpeg' },
    })
    expect(await errorOf(disguised)).toEqual({ status: 422, code: 'preview_invalid' })
    expect(await errorOf(await send(`/${id}/cutout`, await createPreview(), 'PUT'))).toEqual({
      status: 422,
      code: 'preview_invalid',
    })
    expect(await errorOf(await send(`/${id}/preview`, new Uint8Array(PREVIEW_MAX_BYTES + 1), 'PUT'))).toEqual({
      status: 413,
      code: 'payload_too_large',
    })

    expect((await visit(previewUrl)).status).toBe(200)
    expect(await filesIn('images')).toHaveLength(1)
  })

  it('картинка неизвестной модели не сохраняется', async () => {
    const response = await send(`/${UNKNOWN_ID}/preview`, await createPreview(), 'PUT')

    expect(await errorOf(response)).toEqual({ status: 404, code: 'not_found' })
    expect(await filesIn('images')).toEqual([])
  })

  it('прежняя миниатюра удаляется, только когда больше никому не нужна', async () => {
    const [first, second] = [await upload(), await upload(createMask({ cells: 5 }))]
    const setPreview = async (id: string, color: Color) => {
      const response = await send(`/${id}/preview`, await createPreview(color), 'PUT')
      return uploadedPreviewSchema.parse(await response.json()).previewUrl
    }
    const shared = await setPreview(first.id, [10, 20, 30])

    expect(await setPreview(second.id, [10, 20, 30])).toBe(shared)

    await setPreview(first.id, [200, 20, 30])
    expect((await visit(shared)).status).toBe(200)

    await setPreview(second.id, [200, 20, 30])
    const missing = await visit(shared)
    expect(missing.headers.get('cache-control')).toBeNull()
    expect(await errorOf(missing)).toEqual({ status: 404, code: 'not_found' })
    expect(await filesIn('images')).toHaveLength(1)
  })

  it('файл картинки без записи не отдаётся', async () => {
    const image = await createPreview()

    await mkdir(join(api.storageDir, 'images'), { recursive: true })
    await writeFile(join(api.storageDir, 'images', sha256Of(image)), image)

    expect((await visit(`/api/previews/${sha256Of(image)}`)).status).toBe(404)
  })

  it('лимит миниатюр — свой, больше общего', async () => {
    const statuses = async (path: string) => {
      const responses = await Promise.all(Array.from({ length: 70 }, () => api.request(path, { origin: null })))
      return new Set(responses.map(({ status }) => status))
    }

    expect(await statuses(`/api/previews/${'0'.repeat(64)}`)).toEqual(new Set([404]))
    expect(await statuses(`/api/models/${'0'.repeat(64)}`)).toEqual(new Set([403, 429]))
  })
})
