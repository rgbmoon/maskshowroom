import { Inject, Injectable } from '@nestjs/common'
import { and, eq, lt, notExists, sql } from 'drizzle-orm'

import { DATABASE } from '#src/db/constants'
import { models, showrooms } from '#src/db/schema'
import type { Database } from '#src/db/types'

import type { ImageKind, ModelFiles, ModelImages, NewModel, SavedModel } from './types'

const FILES = { sha256: models.sha256, previewSha256: models.previewSha256, cutoutSha256: models.cutoutSha256 }

/** Загруженные модели. */
@Injectable()
export class ModelsRepository {
  private readonly db: Database

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db
  }

  /** Записывает модель. Для известного файла возвращает прежнюю запись и заново отсчитывает её срок без шоурума. */
  async save(model: NewModel): Promise<SavedModel> {
    const [row] = await this.db
      .insert(models)
      .values(model)
      .onConflictDoUpdate({ target: models.sha256, set: { createdAt: sql`now()` } })
      .returning({
        id: models.id,
        sha256: models.sha256,
        sizeBytes: models.sizeBytes,
        roomColor: models.roomColor,
      })

    return row
  }

  async has(sha256: string): Promise<boolean> {
    return (await this.db.$count(models, eq(models.sha256, sha256))) > 0
  }

  async findImages(id: string): Promise<ModelImages | undefined> {
    const rows = await this.db.select(FILES).from(models).where(eq(models.id, id))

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

  private toFiles(rows: ({ sha256: string } & ModelImages)[]): ModelFiles {
    return {
      models: rows.map(({ sha256 }) => sha256),
      images: rows
        .flatMap(({ previewSha256, cutoutSha256 }) => [previewSha256, cutoutSha256])
        .filter((sha256) => sha256 !== null),
    }
  }
}
