import { createHash } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'

import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { models, showrooms } from '#src/db/schema'
import { MaskSender } from '#src/showrooms/mask-sender'
import { ShowroomsRepository } from '#src/showrooms/showrooms.repository'
import { SiteClient } from '#src/showrooms/site-client'
import type { SendResult } from '#src/showrooms/types'
import { DiskStorage } from '#src/storage/disk-storage'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'
import { importedModelSchema, uploadedModelSchema } from '@maskshowroom/contracts/models'
import type { MaskFit } from '@maskshowroom/contracts/models'
import { adminShowroomSchema, showroomListSchema, showroomSchema } from '@maskshowroom/contracts/showrooms'

import { createMarkedJpeg, createPng } from '../fixtures/images'
import { createMask } from '../fixtures/masks'

import { CREDENTIALS, createTestApp } from './test-app'
import type { TestApp } from './test-app'

const UNKNOWN_ID = '33333333-3333-4333-8333-333333333333'
const FIT: MaskFit = { scale: 1.2, offset: [0, 35, -4.5], rotation: [0, 180, 0] }
/** Тяжелее, чем терпит телефон: у неё есть и лёгкая версия. */
const HEAVY = createMask({ cells: 215 }).build()
const SMALL = createMask({ cells: 4 }).build()

const sha256Of = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const createPreview = async (red: number): Promise<Uint8Array> =>
  sharp(await createPng({ pixel: () => [red, 100, 50] }))
    .jpeg()
    .toBuffer()

const createCutout = (red: number): Promise<Uint8Array> => createPng({ pixel: (x) => [red, 100, 50, x < 8 ? 0 : 255] })

describe('отправка масок на другой сайт', () => {
  let home: TestApp
  let site: TestApp
  let homeCookie: string
  let siteCookie: string
  let visitor = 0

  const expectOk = async (response: Response): Promise<unknown> => {
    const body: unknown = await response.json()

    expect(response.ok, JSON.stringify(body)).toBe(true)

    return body
  }

  const uploadModel = async (api: TestApp, cookie: string, glb: Uint8Array): Promise<string> =>
    uploadedModelSchema.parse(
      await expectOk(await api.request('/api/admin/models', { method: 'POST', cookie, body: glb }))
    ).id

  const createShowroom = async (api: TestApp, cookie: string, title: string, modelId: string, fit?: MaskFit) => {
    const body = { title, modelId, fit }

    return adminShowroomSchema.parse(
      await expectOk(await api.request('/api/admin/showrooms', { method: 'POST', cookie, body }))
    ).id
  }

  const setPictures = async (modelId: string, red: number): Promise<void> => {
    const pictures = { preview: await createPreview(red), cutout: await createCutout(red) }

    for (const [kind, body] of Object.entries(pictures)) {
      await expectOk(
        await home.request(`/api/admin/models/${modelId}/${kind}`, { method: 'PUT', cookie: homeCookie, body })
      )
    }
  }

  /** Отправляет всё, как команда: по пути считает файлы, которые ушли на сайт. */
  const send = async () => {
    const client = new SiteClient(site.url)
    const sendFile = vi.spyOn(client, 'sendFile')
    const results: SendResult[] = []
    const files = {
      models: new DiskStorage(join(home.storageDir, 'models')),
      images: new DiskStorage(join(home.storageDir, 'images')),
    }

    await client.login(CREDENTIALS)
    try {
      const { onlyThere } = await new MaskSender(new ShowroomsRepository(home.database.db), files, client).run(
        (result) => results.push(result)
      )

      return { onlyThere, results, files: sendFile.mock.calls.map(([{ kind }]) => kind) }
    } finally {
      await client.logout()
    }
  }

  const visit = async (api: TestApp, path: string): Promise<Response> => {
    visitor += 1
    return api.request(path, { origin: null, headers: { 'X-Forwarded-For': `198.51.100.${visitor}` } })
  }

  /** Всё, что получает посетитель: список и каждая маска вместе с содержимым файлов. Подписи ссылок у сайтов свои. */
  const see = async (api: TestApp) => {
    const { items } = showroomListSchema.parse(await expectOk(await visit(api, '/api/showrooms')))
    const hashOf = async (url: string | null | undefined): Promise<string | null> =>
      url ? sha256Of(new Uint8Array(await (await visit(api, url)).arrayBuffer())) : null

    return Promise.all(
      items.map(async (item) => {
        const { model, lightModel, fit } = showroomSchema.parse(
          await expectOk(await visit(api, `/api/showrooms/${item.id}`))
        )

        return {
          ...item,
          fit,
          model: [model.sizeBytes, await hashOf(model.url)],
          light: [lightModel?.sizeBytes, await hashOf(lightModel?.url)],
          pictures: [await hashOf(item.previewUrl), await hashOf(item.cutoutUrl)],
        }
      })
    )
  }

  const putToSite = (path: string, body: unknown) =>
    site.request(`/api/admin${path}`, { method: 'PUT', cookie: siteCookie, body })

  const errorOf = async (response: Response) => ({
    status: response.status,
    code: apiErrorSchema.parse(await response.json()).code,
  })

  beforeAll(async () => {
    ;[home, site] = await Promise.all([createTestApp(), createTestApp()])
    await Promise.all([home.createAdmin(), site.createAdmin()])
    ;[homeCookie, siteCookie] = await Promise.all([home.login(), site.login()])
  })

  beforeEach(async () => {
    for (const api of [home, site]) {
      await api.database.db.delete(showrooms)
      await api.database.db.delete(models)
      await rm(api.storageDir, { recursive: true, force: true })
    }
  })

  afterAll(() => Promise.all([home?.close(), site?.close()]))

  it('на сайте то же, что на компьютере: порядок, посадка, картинки и файлы байт в байт', async () => {
    const heavyId = await uploadModel(home, homeCookie, HEAVY)
    await setPictures(heavyId, 200)
    await createShowroom(home, homeCookie, 'Heavy', heavyId, FIT)
    await createShowroom(home, homeCookie, 'Small', await uploadModel(home, homeCookie, SMALL))

    expect(await send()).toEqual({
      onlyThere: [],
      results: [
        { title: 'Heavy', status: 'added' },
        { title: 'Small', status: 'added' },
      ],
      files: ['model', 'light', 'preview', 'cutout', 'model'],
    })

    const seen = await see(site)

    expect(seen).toEqual(await see(home))
    expect(seen.map(({ title }) => title)).toEqual(['Small', 'Heavy'])
    expect(seen[1]).toMatchObject({ fit: FIT, light: [expect.any(Number), expect.any(String)] })

    const reports = await Promise.all([home, site].map(({ database }) => database.db.select().from(models)))
    const [homeReport, siteReport] = reports.map((rows) => rows.map(({ report }) => JSON.stringify(report)).sort())

    expect(siteReport).toEqual(homeReport)
  })

  it('вторая отправка ничего не шлёт и не меняет, а после правки уходит только она', async () => {
    const first = await uploadModel(home, homeCookie, SMALL)
    await setPictures(first, 200)
    const firstId = await createShowroom(home, homeCookie, 'First', first)
    const second = await uploadModel(home, homeCookie, createMask({ cells: 6 }).build())
    const secondId = await createShowroom(home, homeCookie, 'Second', second)
    await send()

    const updatedAt = async () =>
      (await site.database.db.select().from(showrooms).orderBy(showrooms.title)).map((row) => row.updatedAt.getTime())
    const before = await updatedAt()

    expect(await send()).toEqual({
      onlyThere: [],
      results: [
        { title: 'First', status: 'unchanged' },
        { title: 'Second', status: 'unchanged' },
      ],
      files: [],
    })
    expect(await updatedAt()).toEqual(before)

    const body = { title: 'Second, fixed', fit: FIT }
    await setPictures(first, 90)
    await expectOk(
      await home.request(`/api/admin/showrooms/${secondId}`, { method: 'PATCH', cookie: homeCookie, body })
    )

    expect(await send()).toMatchObject({
      results: [
        { title: 'First', status: 'updated' },
        { title: 'Second, fixed', status: 'updated' },
      ],
      files: ['preview', 'cutout'],
    })
    expect(await see(site)).toEqual(await see(home))

    // Новая модель у прежней маски: адрес страницы тот же
    const modelId = await uploadModel(home, homeCookie, createMask({ cells: 8 }).build())
    await expectOk(
      await home.request(`/api/admin/showrooms/${firstId}`, { method: 'PATCH', cookie: homeCookie, body: { modelId } })
    )

    expect(await send()).toMatchObject({ files: ['model'], results: [{ status: 'updated' }, { status: 'unchanged' }] })
    expect(await see(site)).toEqual(await see(home))
  })

  it('маски, которых нет на компьютере, остаются на сайте; известный файл не создаёт вторую модель', async () => {
    const siteModelId = await uploadModel(site, siteCookie, SMALL)
    await createShowroom(site, siteCookie, 'Site only', siteModelId)
    await createShowroom(home, homeCookie, 'Mine', await uploadModel(home, homeCookie, SMALL))

    expect(await send()).toEqual({
      onlyThere: ['Site only'],
      results: [{ title: 'Mine', status: 'added' }],
      files: [],
    })

    const rows = await site.database.db.select({ modelId: showrooms.modelId }).from(showrooms)

    expect(rows).toEqual([{ modelId: siteModelId }, { modelId: siteModelId }])
  })

  it('файла маски нет на компьютере — отправка останавливается, на сайте её не видно', async () => {
    await createShowroom(home, homeCookie, 'Lost', await uploadModel(home, homeCookie, SMALL))
    await rm(join(home.storageDir, 'models'), { recursive: true })

    await expect(send()).rejects.toThrow('A file of "Lost" is missing on this computer')
    expect(await see(site)).toEqual([])
  })

  it('модель записывается, только когда на сайте все её файлы', async () => {
    const files = { model: 'a'.repeat(64), light: null, preview: 'b'.repeat(64), cutout: null }
    const response = await putToSite('/models/import', { files, roomColor: '#d27c4a', report: null })

    expect(importedModelSchema.parse(await expectOk(response))).toEqual({
      status: 'files_missing',
      files: ['model', 'preview'],
    })
    expect(await site.database.db.$count(models)).toBe(0)
  })

  it('сайт не принимает чужой хэш, необработанную модель и картинку с метаданными', async () => {
    const marked = await createMarkedJpeg('AUTHOR-MARKER', { pixel: () => [200, 100, 50] })
    const storage = new DiskStorage(join(site.storageDir, 'models'))

    expect(await errorOf(await putToSite(`/models/files/model/${'a'.repeat(64)}`, SMALL))).toEqual({
      status: 400,
      code: 'validation_failed',
    })
    expect(await errorOf(await putToSite(`/models/files/model/${sha256Of(SMALL)}`, SMALL))).toEqual({
      status: 422,
      code: 'model_unsupported',
    })
    expect(await errorOf(await putToSite(`/models/files/preview/${sha256Of(marked)}`, marked))).toEqual({
      status: 422,
      code: 'preview_invalid',
    })
    expect(await errorOf(await putToSite(`/models/files/other/${sha256Of(SMALL)}`, SMALL))).toEqual({
      status: 400,
      code: 'validation_failed',
    })
    expect(await storage.sizeOf(sha256Of(SMALL))).toBeNull()
  })

  it('запись шоурума с неизвестной моделью отклоняется, прежняя остаётся', async () => {
    const id = await createShowroom(site, siteCookie, 'Mask', await uploadModel(site, siteCookie, SMALL))
    const body = { title: 'Broken', modelId: UNKNOWN_ID, fit: FIT, createdAt: '2026-01-01T00:00:00.000Z' }

    expect(await errorOf(await putToSite(`/showrooms/${id}`, body))).toEqual({ status: 400, code: 'validation_failed' })

    const [{ title }] = await site.database.db.select().from(showrooms).where(eq(showrooms.id, id))

    expect(title).toBe('Mask')
  })

  it('неверный пароль — понятный отказ', async () => {
    const attempt = new SiteClient(site.url).login({ ...CREDENTIALS, password: 'wrong-password' })

    await expect(attempt).rejects.toThrow(/password/i)
  })
})
