import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { sha256Schema } from '@maskshowroom/contracts/ids'

import { TEMPORARY_SUFFIX } from './constants'
import type { ModelStorage, StoredFile } from './types'
import { isMissing, syncDirectory, writeDurable } from './utils'

/** Хранит файлы в одном каталоге диска. Моделям и миниатюрам нужны разные каталоги, то есть два экземпляра. */
export class DiskStorage implements ModelStorage {
  private readonly directory: string

  constructor(directory: string) {
    this.directory = directory
  }

  async save(bytes: Uint8Array): Promise<string> {
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    // Имя временного файла своё у каждой записи: одновременные не мешают друг другу
    const temporary = join(this.directory, `${sha256}.${randomUUID()}${TEMPORARY_SUFFIX}`)

    await mkdir(this.directory, { recursive: true })
    try {
      await writeDurable(temporary, bytes)
      await rename(temporary, this.pathOf(sha256))
    } catch (error) {
      await rm(temporary, { force: true })
      throw error
    }
    await syncDirectory(this.directory)

    return sha256
  }

  async sizeOf(sha256: string): Promise<number | null> {
    try {
      const { size } = await stat(this.pathOf(sha256))
      return size
    } catch (error) {
      if (isMissing(error)) return null
      throw error
    }
  }

  async open(sha256: string): Promise<StoredFile | null> {
    const path = this.pathOf(sha256)

    try {
      // Размер берётся у открытого файла: удаление или замена во время отдачи его уже не изменят
      const file = await open(path, 'r')
      try {
        const { size } = await file.stat()
        return { stream: file.createReadStream(), sizeBytes: size }
      } catch (error) {
        await file.close()
        throw error
      }
    } catch (error) {
      if (isMissing(error)) return null
      throw error
    }
  }

  async remove(sha256: string): Promise<void> {
    await rm(this.pathOf(sha256), { force: true })
  }

  async listOlderThan(date: Date): Promise<string[]> {
    const names = await this.namesOlderThan(date)

    return names.filter((name) => sha256Schema.safeParse(name).success)
  }

  async removeTemporary(date: Date): Promise<void> {
    const names = await this.namesOlderThan(date)

    for (const name of names) {
      if (name.endsWith(TEMPORARY_SUFFIX)) await rm(join(this.directory, name), { force: true })
    }
  }

  /** Имена всего, что лежит в каталоге с прошлых времён. Каталога ещё нет — пусто. */
  private async namesOlderThan(date: Date): Promise<string[]> {
    const old: string[] = []

    try {
      for (const name of await readdir(this.directory)) {
        const { mtimeMs } = await stat(join(this.directory, name))
        if (mtimeMs < date.getTime()) old.push(name)
      }
    } catch (error) {
      if (!isMissing(error)) throw error
    }

    return old
  }

  /** Путь собирается только из проверенного хэша: разделителям и точкам в нём взяться неоткуда. */
  private pathOf(sha256: string): string {
    return join(this.directory, sha256Schema.parse(sha256))
  }
}
