import { Inject, Injectable, Logger } from '@nestjs/common'
import type { OnModuleDestroy } from '@nestjs/common'
import connectPgSimple from 'connect-pg-simple'
import type { PGStore } from 'connect-pg-simple'
import session from 'express-session'
import type { Pool } from 'pg'

import { DB_POOL } from '#src/db/constants'

/** Хранилище сессий для `express-session` на общем пуле. */
@Injectable()
export class SessionRepository implements OnModuleDestroy {
  readonly store: PGStore
  private readonly logger = new Logger(SessionRepository.name)

  constructor(@Inject(DB_POOL) pool: Pool) {
    const Store = connectPgSimple(session)

    this.store = new Store({
      pool,
      tableName: 'session',
      createTableIfMissing: false,
      // Срок считается от входа: иначе украденная cookie жила бы, пока ею пользуются
      disableTouch: true,
      errorLog: (message, error) =>
        this.logger.error(`${String(message)} ${error instanceof Error ? error.message : 'unknown error'}`),
    })
  }

  /** Останавливает очистку просроченных сессий до того, как закроется пул. */
  onModuleDestroy(): void {
    this.store.close()
  }
}
