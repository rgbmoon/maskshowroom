import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { models } from '#src/db/schema'
import { applyMigrations } from '#src/db/utils'

import { createTestDatabase } from './test-database'
import type { TestDatabase } from './test-database'

const MIGRATIONS = join(import.meta.dirname, '../../src/db/migrations')

/** Применяет только первые миграции: так выглядит база сервера до обновления. */
const applyFirst = async ({ db }: TestDatabase, count: number): Promise<void> => {
  const folder = await mkdtemp(join(tmpdir(), 'migrations-'))
  try {
    await cp(MIGRATIONS, folder, { recursive: true })
    const path = join(folder, 'meta/_journal.json')
    const journal = JSON.parse(await readFile(path, 'utf8')) as { entries: unknown[] }
    await writeFile(path, JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) }))
    await migrate(db, { migrationsFolder: folder })
  } finally {
    await rm(folder, { recursive: true })
  }
}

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

  it('модель, загруженная до лёгких версий, остаётся без неё и без отчёта', async () => {
    const old = await createTestDatabase({ migrated: false })
    try {
      await applyFirst(old, 3)
      const sha256 = 'a'.repeat(64)
      await old.pool.query('insert into models (sha256, size_bytes, room_color) values ($1, 1, $2)', [
        sha256,
        '#b0aea6',
      ])

      await applyMigrations(old.pool)

      expect(await old.db.select().from(models)).toMatchObject([
        { sha256, sizeBytes: 1, lightSha256: null, lightSizeBytes: null, report: null },
      ])
    } finally {
      await old.drop()
    }
  })
})
