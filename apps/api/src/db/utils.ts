import { join } from 'node:path'

import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'

import { CONNECTION_TIMEOUT_MS } from './constants'
import * as schema from './schema'
import type { Database } from './types'

/** Создаёт пул. Соединения открываются при первом запросе. */
export const createPool = (connectionString: string): Pool =>
  new Pool({ connectionString, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS })

/** Создаёт клиент Drizzle поверх пула. */
export const createDatabase = (pool: Pool): Database => drizzle(pool, { schema })

/** Применяет недостающие миграции. */
export const applyMigrations = async (pool: Pool): Promise<void> => {
  // Папка лежит рядом с этим кодом и в src/db/, и в dist/: туда её копирует сборка, см. vite.config.ts
  await migrate(createDatabase(pool), { migrationsFolder: join(import.meta.dirname, 'migrations') })
}
