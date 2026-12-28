import { randomUUID } from 'node:crypto'

import type { Pool } from 'pg'

import type { Database } from '#src/db/types'
import { applyMigrations, createDatabase, createPool } from '#src/db/utils'

export interface TestDatabase {
  /** Адрес созданной базы: его подставляют в `APP_CONFIG`. */
  url: string
  pool: Pool
  db: Database
  /** Закрывает пул и удаляет базу. */
  drop: () => Promise<void>
}

const runOnServer = async (serverUrl: string, statement: string): Promise<void> => {
  const pool = createPool(serverUrl)

  try {
    await pool.query(statement)
  } finally {
    await pool.end()
  }
}

/**
 * Создаёт отдельную базу со случайным именем на сервере из `DATABASE_URL`. Вызывается в `beforeAll` файла тестов, в паре с
 * `drop` в `afterAll`. По умолчанию миграции уже применены, `migrated: false` оставляет базу пустой.
 */
export const createTestDatabase = async ({ migrated = true } = {}): Promise<TestDatabase> => {
  const serverUrl = process.env.DATABASE_URL

  if (!serverUrl) throw new Error('DATABASE_URL is not set, run: docker compose run --rm test-api')

  const name = `test_${randomUUID().replaceAll('-', '')}`
  const url = new URL(serverUrl)

  url.pathname = `/${name}`
  await runOnServer(serverUrl, `create database ${name}`)

  const pool = createPool(url.href)
  const drop = async (): Promise<void> => {
    await pool.end()
    await runOnServer(serverUrl, `drop database ${name} with (force)`)
  }

  if (migrated) {
    try {
      await applyMigrations(pool)
    } catch (error) {
      await drop()
      throw error
    }
  }

  return { url: url.href, pool, db: createDatabase(pool), drop }
}
