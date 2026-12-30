import { Inject, Injectable } from '@nestjs/common'
import { and, eq, lt, notExists, or, sql } from 'drizzle-orm'

import { DATABASE } from '#src/db/constants'
import { models, showrooms } from '#src/db/schema'
import type { Database } from '#src/db/types'

import type { ImageKind, ImportedModelRow, ModelFiles, ModelImages, NewModel, SavedModel } from './types'

const IMAGES = { previewSha256: models.previewSha256, cutoutSha256: models.cutoutSha256 }
const FILES = { ...IMAGES, sha256: models.sha256, lightSha256: models.lightSha256 }

/** Загруженные модели. */
@Injectable()
export class ModelsRepository {
  private readonly db: Database

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db
  }

  /**
   * Записывает модель. Для известного файла возвращает прежнюю запись, заново отсчитывает её срок без шоурума и
   * обновляет лёгкую версию с отчётом: у старых записей их нет.
   */
  async save(model: NewModel): Promise<SavedModel> {
    const { lightSha256, lightSizeBytes, report } = model
    const [row] = await this.db
      .insert(models)
      .values(model)
      .onConflictDoUpdate({
        target: models.sha256,
        set: { createdAt: sql`now()`, lightSha256, lightSizeBytes, report },
      })
      .returning({
        id: models.id,
        sha256: models.sha256,
        sizeBytes: models.sizeBytes,
        lightSha256: models.lightSha256,
        lightSizeBytes: models.lightSizeBytes,
        roomColor: models.roomColor,
        report: models.report,
      })

    return row
  }

  /** Записывает модель другого сайта. Для известного файла заменяет всё, кроме id, и возвращает прежний id. */
  async import(model: ImportedModelRow): Promise<string> {
    const [{ id }] = await this.db
      .insert(models)
      .values(model)
      .onConflictDoUpdate({ target: models.sha256, set: { ...model, createdAt: sql`now()` } })
      .returning({ id: models.id })

    return id
  }

  /** Принадлежит ли файл какой-нибудь модели: как полная версия или как лёгкая. */
  async has(sha256: string): Promise<boolean> {
    return (await this.db.$count(models, or(eq(models.sha256, sha256), eq(models.lightSha256, sha256)))) > 0
  }

  async findImages(id: string): Promise<ModelImages | undefined> {
    const rows = await this.db.select(IMAGES).from(models).where(eq(models.id, id))

    return rows.at(0)
  }

  async setImage(id: string, kind: ImageKind, sha256: string): Promise<void> {
    await this.db
      .update(models)
      .set(kind === 'preview' ? { previewSha256: sha256 } : { cutoutSha256: sha256 })
      .where(eq(models.id, id))
  }

  /** Чем картинка служит моделям. `undefined` — ни одна на неё не ссылается. */
  async findImageKind(sha256: string): Promise<ImageKind | undefined> {
    if ((await this.db.$count(models, eq(models.previewSha256, sha256))) > 0) return 'preview'
    if ((await this.db.$count(models, eq(models.cutoutSha256, sha256))) > 0) return 'cutout'

    return undefined
  }

  /** Файлы всех моделей. */
  async listFiles(): Promise<ModelFiles> {
    return this.toFiles(await this.db.select(FILES).from(models))
  }

  /** Удаляет модели без шоурумов, записанные раньше `before`, и возвращает их файлы. */
  async deleteUnused(before: Date): Promise<ModelFiles> {
    const used = this.db.select({ id: showrooms.id }).from(showrooms).where(eq(showrooms.modelId, models.id))
    // Шоурум, созданный в этот миг, защищает внешний ключ: удаление не пройдёт целиком и повторится в следующий раз
    const rows = await this.db
      .delete(models)
      .where(and(lt(models.createdAt, before), notExists(used)))
      .returning(FILES)

    return this.toFiles(rows)
  }

  private toFiles(rows: ({ sha256: string; lightSha256: string | null } & ModelImages)[]): ModelFiles {
    const isPresent = (sha256: string | null): sha256 is string => sha256 !== null

    return {
      models: rows.flatMap(({ sha256, lightSha256 }) => [sha256, lightSha256]).filter(isPresent),
      images: rows.flatMap(({ previewSha256, cutoutSha256 }) => [previewSha256, cutoutSha256]).filter(isPresent),
    }
  }
}
