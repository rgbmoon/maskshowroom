import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, open, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { sha256Schema } from '@maskshowroom/contracts/ids'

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
    const temporary = join(this.directory, `${sha256}.${randomUUID()}.tmp`)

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

  async has(sha256: string): Promise<boolean> {
    try {
      await access(this.pathOf(sha256))
      return true
    } catch (error) {
      if (isMissing(error)) return false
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

  /** Путь собирается только из проверенного хэша: разделителям и точкам в нём взяться неоткуда. */
  private pathOf(sha256: string): string {
    return join(this.directory, sha256Schema.parse(sha256))
  }
}
