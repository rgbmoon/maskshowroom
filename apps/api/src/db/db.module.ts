import { Inject, Logger, Module } from '@nestjs/common'
import type { OnApplicationShutdown } from '@nestjs/common'
import type { Pool } from 'pg'

import { ConfigModule } from '#src/config/config.module'
import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'

import { DATABASE, DB_POOL } from './constants'
import { createDatabase, createPool } from './utils'

/** Подключение к базе: пул и клиент Drizzle. Закрывает пул при остановке приложения. */
@Module({
  imports: [ConfigModule],
  providers: [
    { provide: DB_POOL, inject: [APP_CONFIG], useFactory: (config: AppConfig) => createPool(config.databaseUrl) },
    { provide: DATABASE, inject: [DB_POOL], useFactory: createDatabase },
  ],
  exports: [DB_POOL, DATABASE],
})
export class DbModule implements OnApplicationShutdown {
  private readonly logger = new Logger(DbModule.name)
  private readonly pool: Pool

  constructor(@Inject(DB_POOL) pool: Pool) {
    this.pool = pool
    // Без обработчика обрыв простаивающего соединения уронил бы процесс; пул сам откроет новое
    this.pool.on('error', (error) => this.logger.warn(`Idle connection lost: ${error.message}`))
  }

  /** Закрывает соединения после того, как HTTP-сервер ответил на последние запросы. */
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end()
  }
}
