import { Inject, Injectable } from '@nestjs/common'
import { DrizzleQueryError, desc, eq, sql } from 'drizzle-orm'
import { DatabaseError } from 'pg'

import { DATABASE } from '#src/db/constants'
import { models, showrooms } from '#src/db/schema'
import type { Database } from '#src/db/types'
import { DomainError } from '#src/domain-error'
import type { CreateShowroomRequest, UpdateShowroomRequest } from '@maskshowroom/contracts/showrooms'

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

  /** Возвращает `false`, если записи нет. */
  async update(id: string, changes: UpdateShowroomRequest): Promise<boolean> {
    const rows = await this.withKnownModel(
      this.db
        .update(showrooms)
        .set({ ...changes, updatedAt: sql`now()` })
        .where(eq(showrooms.id, id))
        .returning({ id: showrooms.id })
        .execute()
    )

    return rows.length > 0
  }

  /** Возвращает `false`, если записи нет. Модель остаётся. */
  async delete(id: string): Promise<boolean> {
    const rows = await this.db.delete(showrooms).where(eq(showrooms.id, id)).returning({ id: showrooms.id })

    return rows.length > 0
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
        previewSha256: models.previewSha256,
        cutoutSha256: models.cutoutSha256,
        roomColor: models.roomColor,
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
