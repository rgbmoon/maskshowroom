import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { models } from '#src/db/schema'
import { applyMigrations } from '#src/db/utils'

import { createTestDatabase } from './test-database'
import type { TestDatabase } from './test-database'

describe('миграции', () => {
  let database: TestDatabase

  const listTables = async (): Promise<string[]> => {
    const { rows } = await database.pool.query<{ name: string }>(
      `select table_name as name from information_schema.tables where table_schema = 'public' order by table_name`
    )

    return rows.map(({ name }) => name)
  }

  beforeAll(async () => {
    database = await createTestDatabase({ migrated: false })
  })

  afterAll(() => database?.drop())

  it('создают схему на пустой базе, а повторный запуск сохраняет таблицы и данные', async () => {
    expect(await listTables()).toEqual([])

    await applyMigrations(database.pool)
    expect(await listTables()).toEqual(['admin_users', 'models', 'session', 'showrooms'])

    await database.db.insert(models).values({ sha256: 'a'.repeat(64), sizeBytes: 1, roomColor: '#b0aea6' })
    await applyMigrations(database.pool)
    expect(await database.db.$count(models)).toBe(1)
  })
})
