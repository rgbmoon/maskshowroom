import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { models, showrooms } from '#src/db/schema'

import { createTestDatabase } from './test-database'
import type { TestDatabase } from './test-database'

// Коды ошибок PostgreSQL
const RESTRICT_VIOLATION = '23001'
const UNIQUE_VIOLATION = '23505'

describe('ограничения схемы', () => {
  let database: TestDatabase

  const insertModel = async (sha256: string): Promise<string> => {
    const [model] = await database.db
      .insert(models)
      .values({ sha256, sizeBytes: 1, roomColor: '#b0aea6' })
      .returning({ id: models.id })

    return model.id
  }

  beforeAll(async () => {
    database = await createTestDatabase()
  })

  afterAll(() => database?.drop())

  it('не дают удалить модель, на которую ссылается шоурум', async () => {
    const modelId = await insertModel('a'.repeat(64))

    await database.db.insert(showrooms).values({ title: 'Mask', modelId })

    await expect(database.db.delete(models).where(eq(models.id, modelId))).rejects.toMatchObject({
      cause: { code: RESTRICT_VIOLATION },
    })
  })

  it('отклоняют повторный sha256', async () => {
    await insertModel('b'.repeat(64))

    await expect(insertModel('b'.repeat(64))).rejects.toMatchObject({ cause: { code: UNIQUE_VIOLATION } })
  })
})
