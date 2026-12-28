import { inspect } from 'node:util'

import { Logger } from '@nestjs/common'

import { loadDatabaseUrl } from '#src/config/utils'

import { applyMigrations, createPool } from './utils'

const logger = new Logger('Migrate')

const run = async (): Promise<void> => {
  const pool = createPool(loadDatabaseUrl())

  try {
    await applyMigrations(pool)
    logger.log('Migrations applied')
  } finally {
    await pool.end()
  }
}

try {
  await run()
} catch (error) {
  // inspect показывает и причину: Drizzle прячет ошибку базы в `cause`
  logger.error(`Migration failed: ${inspect(error)}`)
  process.exitCode = 1
}
