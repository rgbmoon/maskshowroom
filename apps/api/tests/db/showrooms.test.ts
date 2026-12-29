import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { models, showrooms } from '#src/db/schema'
import { DEFAULT_MASK_FIT } from '@maskshowroom/contracts/constants'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'
import type { ModelReport } from '@maskshowroom/contracts/models'
import {
  adminShowroomListSchema,
  adminShowroomSchema,
  showroomListSchema,
  showroomSchema,
} from '@maskshowroom/contracts/showrooms'

import { createTestApp } from './test-app'
import type { TestApp } from './test-app'

const UNKNOWN_ID = '33333333-3333-4333-8333-333333333333'
const PREVIEW_SHA256 = 'f'.repeat(64)
const CUTOUT_SHA256 = 'e'.repeat(64)
const LIGHT_SHA256 = 'd'.repeat(64)
const REPORT: ModelReport = {
  triangles: 240_000,
  sizeBytes: 10,
  textures: { total: 1, resized: 0, maxSide: 4096 },
  light: { status: 'made', triangles: 60_000, sizeBytes: 5 },
}
const FIT = { scale: 1.2, offset: [0, 35, -4.5], rotation: [0, 180, 0] }
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z')

describe('шоурумы', () => {
  let api: TestApp
  let cookie: string
  let modelId: string
  let otherModelId: string

  const admin = (path = '', options: { method?: string; body?: unknown } = {}) =>
    api.request(`/api/admin/showrooms${path}`, { ...options, cookie })

  const create = async (title: string) =>
    adminShowroomSchema.parse(await (await admin('', { method: 'POST', body: { title, modelId } })).json())

  const errorOf = async (response: Response) => ({
    status: response.status,
    error: apiErrorSchema.parse(await response.json()),
  })

  beforeAll(async () => {
    api = await createTestApp()
    await api.createAdmin()
    cookie = await api.login()

    const rows = await api.database.db
      .insert(models)
      .values([
        {
          sha256: 'a'.repeat(64),
          sizeBytes: 10,
          roomColor: '#d27c4a',
          previewSha256: PREVIEW_SHA256,
          cutoutSha256: CUTOUT_SHA256,
          lightSha256: LIGHT_SHA256,
          lightSizeBytes: 5,
          report: REPORT,
        },
        { sha256: 'b'.repeat(64), sizeBytes: 20, roomColor: '#b0aea6' },
      ])
      .returning({ id: models.id })

    ;[modelId, otherModelId] = rows.map(({ id }) => id)
  })

  beforeEach(async () => {
    await api.database.db.delete(showrooms)
  })

  afterAll(() => api?.close())

  it('созданный шоурум виден администратору и посетителю', async () => {
    const response = await admin('', { method: 'POST', body: { title: '  Mask  ', modelId } })

    expect(response.status).toBe(201)

    const created = adminShowroomSchema.parse(await response.json())
    const summary = {
      id: created.id,
      title: 'Mask',
      previewUrl: `/api/previews/${PREVIEW_SHA256}`,
      cutoutUrl: `/api/previews/${CUTOUT_SHA256}`,
      roomColor: '#d27c4a',
    }

    expect(created).toMatchObject({ ...summary, modelId, model: { sizeBytes: 10 }, fit: DEFAULT_MASK_FIT })
    expect(created.model.url).toContain('a'.repeat(64))

    expect(created.lightModel?.url).toContain(LIGHT_SHA256)
    const { model, lightModel, report, fit, ...adminSummary } = created
    expect(lightModel).toMatchObject({ sizeBytes: 5 })
    expect(report).toEqual(REPORT)

    expect(adminShowroomSchema.parse(await (await admin(`/${created.id}`)).json())).toEqual(created)
    expect(adminShowroomListSchema.parse(await (await admin()).json())).toEqual({ items: [adminSummary] })

    const list = await api.request('/api/showrooms')
    const one = await api.request(`/api/showrooms/${created.id}`)

    // Ответ сравнивается целиком: ссылка на модель в список попасть не должна, а отчёт — ни в один из них
    expect(await list.json()).toEqual({ items: [summary] })
    expect(await one.json()).toEqual({ ...summary, model, lightModel, fit })
    expect(list.headers.get('cache-control')).toBe('no-cache')
    expect(one.headers.get('cache-control')).toBe('private, no-store')
  })

  it('список идёт от новых к старым, а при равном времени порядок постоянный', async () => {
    const rows = await api.database.db
      .insert(showrooms)
      .values([
        { title: 'Old', modelId, createdAt: LONG_AGO },
        ...['One', 'Two', 'Three'].map((title) => ({ title, modelId, createdAt: new Date('2021-01-01T00:00:00Z') })),
      ])
      .returning({ id: showrooms.id })
    const [old, ...same] = rows.map(({ id }) => id)
    const { items } = showroomListSchema.parse(await (await api.request('/api/showrooms')).json())

    expect(items.map(({ id }) => id)).toEqual([...same.sort().reverse(), old])
  })

  it('PATCH меняет только присланные поля и время изменения', async () => {
    const { id } = await create('Mask')

    await api.database.db.update(showrooms).set({ createdAt: LONG_AGO, updatedAt: LONG_AGO })

    const response = await admin(`/${id}`, { method: 'PATCH', body: { title: 'Renamed' } })
    const renamed = adminShowroomSchema.parse(await response.json())

    expect(response.status).toBe(200)
    expect(renamed).toMatchObject({ id, title: 'Renamed', modelId, createdAt: LONG_AGO.toISOString() })
    expect(Date.parse(renamed.updatedAt)).toBeGreaterThan(LONG_AGO.getTime())

    const moved = await admin(`/${id}`, { method: 'PATCH', body: { modelId: otherModelId } })

    expect(adminShowroomSchema.parse(await moved.json())).toMatchObject({
      title: 'Renamed',
      modelId: otherModelId,
      previewUrl: null,
      roomColor: '#b0aea6',
      model: { sizeBytes: 20 },
      lightModel: null,
      report: null,
    })
  })

  it('поправки посадки сохраняются, доходят до посетителя и не сбрасываются чужой правкой', async () => {
    const response = await admin('', { method: 'POST', body: { title: 'Mask', modelId, fit: FIT } })
    const { id, fit } = adminShowroomSchema.parse(await response.json())

    expect(fit).toEqual(FIT)
    await admin(`/${id}`, { method: 'PATCH', body: { title: 'Renamed' } })
    expect(showroomSchema.parse(await (await api.request(`/api/showrooms/${id}`)).json()).fit).toEqual(FIT)

    await admin(`/${id}`, { method: 'PATCH', body: { fit: DEFAULT_MASK_FIT } })
    expect(showroomSchema.parse(await (await api.request(`/api/showrooms/${id}`)).json()).fit).toEqual(DEFAULT_MASK_FIT)
  })

  it('удаление убирает шоурум и оставляет модель', async () => {
    const { id } = await create('Mask')

    expect((await admin(`/${id}`, { method: 'DELETE' })).status).toBe(204)
    expect((await api.request(`/api/showrooms/${id}`)).status).toBe(404)
    expect(await api.database.db.$count(models, eq(models.id, modelId))).toBe(1)
  })

  it('срок модели без шоурума начинается, когда она его потеряла, а не раньше', async () => {
    const isOld = async (id: string): Promise<boolean> =>
      (await api.database.db.$count(models, and(eq(models.id, id), eq(models.createdAt, LONG_AGO)))) === 1
    const makeOld = () => api.database.db.update(models).set({ createdAt: LONG_AGO })
    const { id } = await create('Mask')

    await makeOld()
    await admin(`/${id}`, { method: 'PATCH', body: { title: 'Renamed' } })
    await admin(`/${id}`, { method: 'PATCH', body: { title: 'Same model', modelId } })
    expect([await isOld(modelId), await isOld(otherModelId)]).toEqual([true, true])

    await admin(`/${id}`, { method: 'PATCH', body: { modelId: otherModelId } })
    expect([await isOld(modelId), await isOld(otherModelId)]).toEqual([false, true])

    await makeOld()
    await admin(`/${id}`, { method: 'DELETE' })
    expect([await isOld(modelId), await isOld(otherModelId)]).toEqual([true, false])
  })

  it('несуществующая модель — ошибка поля modelId', async () => {
    const { id } = await create('Mask')
    const expected = { status: 400, error: { code: 'validation_failed', fields: [{ path: 'modelId' }] } }

    expect(
      await errorOf(await admin('', { method: 'POST', body: { title: 'Mask', modelId: UNKNOWN_ID } }))
    ).toMatchObject(expected)
    expect(await errorOf(await admin(`/${id}`, { method: 'PATCH', body: { modelId: UNKNOWN_ID } }))).toMatchObject(
      expected
    )
  })

  it('неизвестный шоурум — 404', async () => {
    const expected = { status: 404, error: { code: 'not_found' } }

    expect(await errorOf(await api.request(`/api/showrooms/${UNKNOWN_ID}`))).toMatchObject(expected)
    expect(await errorOf(await admin(`/${UNKNOWN_ID}`))).toMatchObject(expected)
    expect(await errorOf(await admin(`/${UNKNOWN_ID}`, { method: 'DELETE' }))).toMatchObject(expected)
    expect(await errorOf(await admin(`/${UNKNOWN_ID}`, { method: 'PATCH', body: { title: 'Mask' } }))).toMatchObject(
      expected
    )
  })

  it('каталог отвечает 60 раз в минуту на адрес, счётчики списка и маски раздельные', async () => {
    const { id } = await create('Mask')
    const from = (address: string) => ({ headers: { 'X-Forwarded-For': address } })

    for (const path of ['/api/showrooms', `/api/showrooms/${id}`]) {
      const responses = await Promise.all(Array.from({ length: 61 }, () => api.request(path, from('203.0.113.1'))))
      const statuses = responses.map(({ status }) => status)

      expect(
        statuses.filter((status) => status === 200),
        path
      ).toHaveLength(60)
      expect(
        statuses.filter((status) => status === 429),
        path
      ).toHaveLength(1)
      expect((await api.request(path, from('203.0.113.2'))).status).toBe(200)
    }

    // Ответ маски проходит схему и под нагрузкой
    showroomSchema.parse(await (await api.request(`/api/showrooms/${id}`, from('203.0.113.2'))).json())
  })
})
