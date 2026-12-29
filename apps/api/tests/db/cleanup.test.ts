import { mkdir, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { Logger } from '@nestjs/common'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { models, showrooms } from '#src/db/schema'
import { CleanupService } from '#src/models/cleanup.service'
import { MODEL_FILES } from '#src/models/constants'
import { FileQueue } from '#src/models/file-queue'
import type { ModelStorage } from '#src/storage/types'
import { uploadedModelSchema } from '@maskshowroom/contracts/models'

import { createPng } from '../fixtures/images'
import { createMask } from '../fixtures/masks'

import { createTestApp } from './test-app'
import type { TestApp } from './test-app'

const HOUR_MS = 60 * 60 * 1000
const OLD = 25
const FRESH = 23

const hash = (digit: string): string => digit.repeat(64)

interface ModelFiles {
  preview?: string
  cutout?: string
  light?: string
}

describe('уборка', () => {
  let api: TestApp
  let cookie: string

  const cleanup = () => api.app.get(CleanupService).run()

  const hoursAgo = (hours: number): Date => new Date(Date.now() - hours * HOUR_MS)

  const put = async (directory: 'models' | 'images', name: string, ageHours: number): Promise<void> => {
    const path = join(api.storageDir, directory, name)
    await writeFile(path, 'content')
    await utimes(path, hoursAgo(ageHours), hoursAgo(ageHours))
  }

  const filesIn = async (directory: 'models' | 'images') => (await readdir(join(api.storageDir, directory))).sort()

  /** Модель с файлом того же возраста. */
  const addModel = async (digit: string, ageHours: number, files: ModelFiles = {}) => {
    await put('models', hash(digit), ageHours)
    const [{ id }] = await api.database.db
      .insert(models)
      .values({
        sha256: hash(digit),
        sizeBytes: 7,
        roomColor: '#d27c4a',
        createdAt: hoursAgo(ageHours),
        previewSha256: files.preview,
        cutoutSha256: files.cutout,
        lightSha256: files.light,
        lightSizeBytes: files.light === undefined ? undefined : 7,
      })
      .returning({ id: models.id })
    return id
  }

  const upload = async (mask = createMask()) => {
    const response = await api.request('/api/admin/models', {
      method: 'POST',
      cookie,
      body: mask.build(),
      headers: { 'Content-Type': 'model/gltf-binary' },
    })
    return uploadedModelSchema.parse(await response.json())
  }

  beforeAll(async () => {
    api = await createTestApp()
    await api.createAdmin()
    cookie = await api.login()
  })

  beforeEach(async () => {
    await api.database.db.delete(showrooms)
    await api.database.db.delete(models)
    await rm(api.storageDir, { recursive: true, force: true })
    for (const directory of ['models', 'images']) await mkdir(join(api.storageDir, directory), { recursive: true })
  })

  afterEach(() => vi.restoreAllMocks())

  afterAll(() => api?.close())

  it('удаляет старую модель без шоурума вместе с её картинками, даже свежими', async () => {
    await put('images', hash('1'), 0)
    await put('images', hash('2'), 0)
    await addModel('a', OLD, { preview: hash('1'), cutout: hash('2') })

    await cleanup()

    expect(await api.database.db.$count(models)).toBe(0)
    expect(await filesIn('models')).toEqual([])
    expect(await filesIn('images')).toEqual([])
  })

  it('не трогает модель с шоурумом, свежую модель и общую картинку', async () => {
    await put('images', hash('1'), OLD)
    await put('images', hash('2'), OLD)
    const used = await addModel('a', OLD, { preview: hash('1'), cutout: hash('2') })
    await api.database.db.insert(showrooms).values({ title: 'Mask', modelId: used })
    const fresh = await addModel('b', FRESH)
    await addModel('c', OLD, { preview: hash('1') })

    await cleanup()

    const rows = await api.database.db.select({ id: models.id }).from(models)
    expect(rows.map(({ id }) => id).sort()).toEqual([used, fresh].sort())
    expect(await filesIn('models')).toEqual([hash('a'), hash('b')])
    expect(await filesIn('images')).toEqual([hash('1'), hash('2')])
  })

  it('удаляет лёгкую версию вместе с моделью, только если она не нужна другой', async () => {
    for (const digit of ['1', '2', '3']) await put('models', hash(digit), OLD)
    await addModel('a', OLD, { light: hash('1') })
    // Общая лёгкая версия и файл, который для одной модели лёгкий, а для другой полный
    await addModel('b', OLD, { light: hash('2') })
    await addModel('c', FRESH, { light: hash('2') })
    await addModel('d', OLD, { light: hash('e') })
    await addModel('e', FRESH, { light: hash('3') })

    await cleanup()

    expect(await filesIn('models')).toEqual(['2', '3', 'c', 'e'].map(hash))
  })

  it('удаляет старые файлы без записей и остатки записей, а свежие оставляет', async () => {
    await addModel('a', FRESH)
    for (const directory of ['models', 'images'] as const) {
      await put(directory, hash('d'), OLD)
      await put(directory, hash('e'), FRESH)
      await put(directory, `${hash('f')}.old.tmp`, 2)
      await put(directory, `${hash('f')}.new.tmp`, 0)
    }

    await cleanup()

    expect(await filesIn('models')).toEqual([hash('a'), hash('e'), `${hash('f')}.new.tmp`])
    expect(await filesIn('images')).toEqual([hash('e'), `${hash('f')}.new.tmp`])
  })

  it('без единой модели в базе файлы без записей целы, а о них есть предупреждение', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue()

    // Последнюю модель удаляет сама уборка: её файлы и остатки записей — единственное, что можно убрать
    await put('images', hash('1'), OLD)
    await addModel('a', OLD, { preview: hash('1') })
    await put('models', hash('b'), OLD)
    await put('models', hash('c'), OLD)
    await put('models', `${hash('f')}.old.tmp`, OLD)
    await put('images', hash('2'), OLD)

    await cleanup()

    expect(await api.database.db.$count(models)).toBe(0)
    expect(await filesIn('models')).toEqual([hash('b'), hash('c')])
    expect(await filesIn('images')).toEqual([hash('2')])
    expect(warn.mock.calls).toEqual([['The database has no models, so 3 files without records were kept']])
  })

  it('повторная загрузка старой брошенной модели начинает её срок заново', async () => {
    const { id } = await upload()
    const [name] = await filesIn('models')
    await api.database.db
      .update(models)
      .set({ createdAt: hoursAgo(OLD) })
      .where(eq(models.id, id))
    await utimes(join(api.storageDir, 'models', name), hoursAgo(OLD), hoursAgo(OLD))

    expect((await upload()).id).toBe(id)
    await cleanup()

    expect(await api.database.db.$count(models)).toBe(1)
    expect(await filesIn('models')).toEqual([name])
  })

  it('маска, загруженная до копии для тени, цела, пока шоурум не перейдёт на новый файл', async () => {
    await put('images', hash('1'), OLD)
    const old = await addModel('a', OLD, { preview: hash('1') })
    const [showroom] = await api.database.db
      .insert(showrooms)
      .values({ title: 'Mask', modelId: old })
      .returning({ id: showrooms.id })
    // Тот же файл автора теперь даёт другие байты, и это другая модель
    const renewed = await upload(createMask({ cells: 80 }))

    await cleanup()
    expect(renewed.id).not.toBe(old)
    expect(await filesIn('models')).toHaveLength(2)
    expect(await filesIn('images')).toEqual([hash('1')])

    const response = await api.request(`/api/admin/showrooms/${showroom.id}`, {
      method: 'PATCH',
      cookie,
      body: { modelId: renewed.id },
    })
    expect(response.status).toBe(200)
    // Снятая с шоурума модель живёт ещё сутки
    await cleanup()
    expect(await api.database.db.$count(models)).toBe(2)
    await api.database.db
      .update(models)
      .set({ createdAt: hoursAgo(OLD) })
      .where(eq(models.id, old))
    await cleanup()

    const rows = await api.database.db.select({ id: models.id, sha256: models.sha256 }).from(models)
    expect(rows.map(({ id }) => id)).toEqual([renewed.id])
    expect(await filesIn('models')).toEqual([rows[0].sha256])
    expect(await filesIn('images')).toEqual([])
  })

  it('загрузка того же файла во время уборки не остаётся без файла', async () => {
    // Старый файл без записи — тот самый, который уборка собирается удалить
    await upload()
    const [name] = await filesIn('models')
    await api.database.db.delete(models)
    // В пустой базе уборка файлов без записей не трогает
    await addModel('a', FRESH)
    await utimes(join(api.storageDir, 'models', name), hoursAgo(OLD), hoursAgo(OLD))

    // Уборка уже выбрала файл и медлит: без общей очереди загрузка успела бы закончиться до удаления
    const files = api.app.get<ModelStorage>(MODEL_FILES)
    const list = files.listOlderThan.bind(files)
    let uploading: Promise<unknown> | undefined
    vi.spyOn(files, 'listOlderThan').mockImplementationOnce(async (date) => {
      const names = await list(date)
      uploading = upload()
      await Promise.race([uploading, new Promise((resolve) => setTimeout(resolve, 500))])
      return names
    })

    await cleanup()
    await uploading

    expect(await api.database.db.$count(models)).toBe(2)
    expect(await filesIn('models')).toEqual([name, hash('a')].sort())
  })

  it('картинка и модель сохраняются в одной очереди с уборкой', async () => {
    const { id } = await upload()
    const preview = await sharp(await createPng({ pixel: () => [200, 100, 50] }))
      .jpeg()
      .toBuffer()
    const log: string[] = []
    let release = (): void => undefined
    const blocker = api.app.get(FileQueue).run(() => new Promise<void>((resolve) => (release = resolve)))
    const waiting = [
      cleanup().then(() => log.push('cleanup')),
      upload().then(() => log.push('model')),
      api
        .request(`/api/admin/models/${id}/preview`, { method: 'PUT', cookie, body: preview })
        .then(({ status }) => log.push(`image ${status}`)),
    ]

    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(log).toEqual([])

    release()
    await blocker
    await Promise.all(waiting)
    expect(log.sort()).toEqual(['cleanup', 'image 200', 'model'])
  })
})
