import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, truncate, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buffer } from 'node:stream/consumers'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DiskStorage } from '#src/storage/disk-storage'

const CONTENT = new Uint8Array(300_000).map((_, i) => i % 251)
const SHA256 = createHash('sha256').update(CONTENT).digest('hex')

describe('DiskStorage', () => {
  let root: string
  let directory: string
  let storage: DiskStorage

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'storage-'))
    directory = join(root, 'files')
    storage = new DiskStorage(directory)
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const read = async (sha256: string): Promise<Buffer | null> => {
    const file = await storage.open(sha256)
    return file && buffer(file.stream)
  }

  it('сохраняет, находит, отдаёт и удаляет файл', async () => {
    expect(await storage.save(CONTENT)).toBe(SHA256)
    expect(await storage.sizeOf(SHA256)).toBe(CONTENT.byteLength)

    const file = await storage.open(SHA256)
    expect(file?.sizeBytes).toBe(CONTENT.byteLength)
    expect(Buffer.compare(await buffer(file!.stream), CONTENT)).toBe(0)

    await storage.remove(SHA256)
    expect(await storage.sizeOf(SHA256)).toBeNull()
  })

  it('спокойно относится к отсутствию файла и каталога', async () => {
    expect(await storage.sizeOf(SHA256)).toBeNull()
    expect(await storage.open(SHA256)).toBeNull()
    await expect(storage.remove(SHA256)).resolves.toBeUndefined()
  })

  it('одновременные записи одного содержимого дают один целый файл', async () => {
    await Promise.all(Array.from({ length: 20 }, () => storage.save(CONTENT)))

    expect(await readdir(directory)).toEqual([SHA256])
    expect(Buffer.compare((await read(SHA256))!, CONTENT)).toBe(0)
  })

  it.each(['', '../secret', `../${SHA256}`, `${SHA256}/..`, `${SHA256}\0`, `${SHA256}\n`, SHA256.toUpperCase(), '.'])(
    'не принимает имя %j',
    async (name) => {
      await mkdir(directory)
      await writeFile(join(root, 'secret'), 'secret')
      await writeFile(join(root, SHA256), 'secret')

      await expect(storage.sizeOf(name)).rejects.toThrow()
      await expect(storage.open(name)).rejects.toThrow()
      await expect(storage.remove(name)).rejects.toThrow()
      expect(await readdir(root)).toEqual([SHA256, 'files', 'secret'].sort())
    }
  )

  it('остаток оборванной записи не виден и не мешает новой', async () => {
    await mkdir(directory)
    await writeFile(join(directory, `${SHA256}.interrupted.tmp`), CONTENT.subarray(0, 1000))

    expect(await storage.sizeOf(SHA256)).toBeNull()
    expect(await storage.open(SHA256)).toBeNull()

    await storage.save(CONTENT)
    expect(Buffer.compare((await read(SHA256))!, CONTENT)).toBe(0)
  })

  it('пишет рядом и подменяет файл целиком', async () => {
    await storage.save(CONTENT)
    const path = join(directory, SHA256)
    const before = await stat(path)
    const reader = await storage.open(SHA256)

    await storage.save(CONTENT)

    // Запись поверх оставила бы тот же файл, и читатель увидел бы его половину
    expect((await stat(path)).ino).not.toBe(before.ino)
    expect(Buffer.compare(await buffer(reader!.stream), CONTENT)).toBe(0)
  })

  it('повторная запись чинит испорченный файл', async () => {
    await storage.save(CONTENT)
    await truncate(join(directory, SHA256), 10)

    await storage.save(CONTENT)

    expect(Buffer.compare(await readFile(join(directory, SHA256)), CONTENT)).toBe(0)
  })

  it('неудачная запись не оставляет временного файла', async () => {
    // Каталог на месте файла: переименование не пройдёт
    await mkdir(join(directory, SHA256, 'busy'), { recursive: true })

    await expect(storage.save(CONTENT)).rejects.toThrow()

    expect(await readdir(directory)).toEqual([SHA256])
  })

  describe('старые файлы', () => {
    const LIMIT = new Date('2026-01-02T00:00:00Z')
    const BEFORE = new Date('2026-01-01T00:00:00Z')
    const AFTER = new Date('2026-01-03T00:00:00Z')
    const OTHER_SHA256 = 'a'.repeat(64)

    const put = async (name: string, time: Date): Promise<void> => {
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, name), 'content')
      await utimes(join(directory, name), time, time)
    }

    it('перечисляет только старые файлы с именем-хэшем', async () => {
      await put(SHA256, BEFORE)
      await put(OTHER_SHA256, AFTER)
      await put(`${SHA256}.interrupted.tmp`, BEFORE)
      await put('.keep', BEFORE)

      expect(await storage.listOlderThan(LIMIT)).toEqual([SHA256])
    })

    it('повторное сохранение делает файл новым', async () => {
      await put(SHA256, BEFORE)
      await storage.save(CONTENT)

      expect(await storage.listOlderThan(LIMIT)).toEqual([])
    })

    it('удаляет только старые временные файлы', async () => {
      await put(SHA256, BEFORE)
      await put(`${SHA256}.old.tmp`, BEFORE)
      await put(`${SHA256}.new.tmp`, AFTER)

      await storage.removeTemporary(LIMIT)

      expect((await readdir(directory)).sort()).toEqual([SHA256, `${SHA256}.new.tmp`])
    })

    it('без каталога искать нечего', async () => {
      expect(await storage.listOlderThan(LIMIT)).toEqual([])
      await expect(storage.removeTemporary(LIMIT)).resolves.toBeUndefined()
    })
  })
})
