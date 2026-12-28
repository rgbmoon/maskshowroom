import { Inject, Injectable } from '@nestjs/common'
import type { Pool, QueryConfig } from 'pg'

import { DB_POOL } from '#src/db/constants'

import { PING_TIMEOUT_MS } from './constants'

/** Проверочный запрос к базе. */
@Injectable()
export class HealthRepository {
  private readonly pool: Pool

  constructor(@Inject(DB_POOL) pool: Pool) {
    this.pool = pool
  }

  /** Завершается ошибкой, если база не ответила вовремя. Ожидание соединения ограничивает сам пул. */
  async ping(): Promise<void> {
    const query: QueryConfig & { query_timeout: number } = { text: 'select 1', query_timeout: PING_TIMEOUT_MS }

    await this.pool.query(query)
  }
}
