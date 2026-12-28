import { Inject, Injectable } from '@nestjs/common'
import type { NestMiddleware } from '@nestjs/common'
import type { Request, RequestHandler, Response } from 'express'
import session from 'express-session'

import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'

import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from './constants'
import { SessionRepository } from './session.repository'
import { sessionCookieOptions } from './utils'

/** Читает сессию по cookie в `request.session`. Пустая сессия не сохраняется и cookie не ставит. */
@Injectable()
export class SessionMiddleware implements NestMiddleware<Request, Response> {
  readonly use: RequestHandler

  constructor(@Inject(APP_CONFIG) config: AppConfig, @Inject(SessionRepository) { store }: SessionRepository) {
    this.use = session({
      name: SESSION_COOKIE_NAME,
      secret: config.sessionSecret,
      store,
      resave: false,
      saveUninitialized: false,
      cookie: { ...sessionCookieOptions(config.cookieSecure), maxAge: SESSION_TTL_MS },
    })
  }
}
