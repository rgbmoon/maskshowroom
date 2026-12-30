import { Inject, Injectable } from '@nestjs/common'
import { DrizzleQueryError, desc, eq, sql } from 'drizzle-orm'
import { DatabaseError } from 'pg'

import { DATABASE } from '#src/db/constants'
import { models, showrooms } from '#src/db/schema'
import type { Database } from '#src/db/types'
import { DomainError } from '#src/domain-error'
import type {
  CreateShowroomRequest,
  PutShowroomRequest,
  UpdateShowroomRequest,
} from '@maskshowroom/contracts/showrooms'

import { FOREIGN_KEY_VIOLATION } from './constants'
import type { ShowroomRow } from './types'

/** Шоурумы. */
@Injectable()
export class ShowroomsRepository {
  private readonly db: Database

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db
  }

  /** Новые первыми. У созданных одновременно порядок задаёт id. */
  list(): Promise<ShowroomRow[]> {
    return this.select().orderBy(desc(showrooms.createdAt), desc(showrooms.id))
  }

  async findById(id: string): Promise<ShowroomRow | undefined> {
    const rows = await this.select().where(eq(showrooms.id, id))

    return rows.at(0)
  }

  /** Возвращает id новой записи. */
  async create(values: CreateShowroomRequest): Promise<string> {
    const [{ id }] = await this.withKnownModel(
      this.db.insert(showrooms).values(values).returning({ id: showrooms.id }).execute()
    )

    return id
  }

  /** Создаёт или заменяет запись с этим id. Та же самая запись не меняется, и время её правки — тоже. */
  put(id: string, { createdAt, ...values }: PutShowroomRequest): Promise<void> {
    return this.withKnownModel(
      this.db.transaction(async (tx) => {
        const previous = await this.lockModelId(tx, id)

        await tx
          .insert(showrooms)
          .values({ id, ...values, createdAt: new Date(createdAt) })
          .onConflictDoUpdate({
            target: showrooms.id,
            set: { ...values, createdAt: new Date(createdAt), updatedAt: sql`now()` },
            setWhere: sql`(${showrooms.title}, ${showrooms.modelId}, ${showrooms.fit}, ${showrooms.createdAt})
              is distinct from (excluded.title, excluded.model_id, excluded.fit, excluded.created_at)`,
          })
        if (previous !== undefined && previous !== values.modelId) await this.restartUnusedTerm(tx, previous)
      })
    )
  }

  /** Возвращает `false`, если записи нет. */
  update(id: string, changes: UpdateShowroomRequest): Promise<boolean> {
    return this.withKnownModel(
      this.db.transaction(async (tx) => {
        const previous = await this.lockModelId(tx, id)

        if (previous === undefined) return false

        await tx
          .update(showrooms)
          .set({ ...changes, updatedAt: sql`now()` })
          .where(eq(showrooms.id, id))
        if (changes.modelId !== undefined && changes.modelId !== previous) await this.restartUnusedTerm(tx, previous)

        return true
      })
    )
  }

  /** Возвращает `false`, если записи нет. Модель остаётся. */
  delete(id: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.delete(showrooms).where(eq(showrooms.id, id)).returning({ modelId: showrooms.modelId })
      const deleted = rows.at(0)

      if (!deleted) return false

      await this.restartUnusedTerm(tx, deleted.modelId)

      return true
    })
  }

  /** Модель шоурума. Строка блокируется: одновременная правка не подменит прежнюю модель до записи новой. */
  private async lockModelId(tx: Pick<Database, 'select'>, id: string): Promise<string | undefined> {
    const rows = await tx
      .select({ modelId: showrooms.modelId })
      .from(showrooms)
      .where(eq(showrooms.id, id))
      .for('update')

    return rows.at(0)?.modelId
  }

  /** Заново отсчитывает срок модели, потерявшей шоурум: ошибку успевают исправить до уборки. */
  private async restartUnusedTerm(tx: Pick<Database, 'update'>, modelId: string): Promise<void> {
    await tx
      .update(models)
      .set({ createdAt: sql`now()` })
      .where(eq(models.id, modelId))
  }

  private select() {
    return this.db
      .select({
        id: showrooms.id,
        title: showrooms.title,
        modelId: showrooms.modelId,
        createdAt: showrooms.createdAt,
        updatedAt: showrooms.updatedAt,
        sha256: models.sha256,
        sizeBytes: models.sizeBytes,
        lightSha256: models.lightSha256,
        lightSizeBytes: models.lightSizeBytes,
        previewSha256: models.previewSha256,
        cutoutSha256: models.cutoutSha256,
        roomColor: models.roomColor,
        report: models.report,
        fit: showrooms.fit,
      })
      .from(showrooms)
      .innerJoin(models, eq(models.id, showrooms.modelId))
      .$dynamic()
  }

  /** Модель проверяет внешний ключ, а не отдельный запрос: между ним и записью модель могли бы удалить. */
  private async withKnownModel<T>(query: Promise<T>): Promise<T> {
    try {
      return await query
    } catch (error) {
      const cause = error instanceof DrizzleQueryError ? error.cause : undefined

      if (cause instanceof DatabaseError && cause.code === FOREIGN_KEY_VIOLATION) {
        throw new DomainError('validation_failed', 'Check the fields', [{ path: 'modelId', message: 'Unknown model' }])
      }

      throw error
    }
  }
}
