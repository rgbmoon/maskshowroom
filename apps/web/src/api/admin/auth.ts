import { inject, injectable } from 'inversify'

import type { HttpClient } from '#src/api/http-client'
import { TOKENS } from '#src/tokens'
import { sessionUserSchema } from '@maskshowroom/contracts/auth'
import type { LoginRequest, SessionUser } from '@maskshowroom/contracts/auth'

/** Вход и сессия администратора. */
@injectable()
export class AuthApi {
  private readonly http: HttpClient

  constructor(@inject(TOKENS.httpClient) http: HttpClient) {
    this.http = http
  }

  /** Кто вошёл. Без сессии — отказ `unauthorized`. */
  me(signal: AbortSignal): Promise<SessionUser> {
    return this.http.get('/api/auth/me', sessionUserSchema, signal)
  }

  login(credentials: LoginRequest, signal: AbortSignal): Promise<SessionUser> {
    return this.http.request('POST', '/api/auth/login', sessionUserSchema, { signal, body: credentials })
  }

  logout(signal: AbortSignal): Promise<void> {
    return this.http.command('POST', '/api/auth/logout', { signal })
  }
}
