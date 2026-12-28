import { inject, injectable } from 'inversify'

import { TOKENS } from '#src/tokens'
import { showroomListSchema, showroomSchema } from '@maskshowroom/contracts/showrooms'
import type { Showroom, ShowroomList } from '@maskshowroom/contracts/showrooms'

import type { HttpClient } from './http-client'

/** Публичный каталог шоурумов. */
@injectable()
export class ShowroomsApi {
  private readonly http: HttpClient

  constructor(@inject(TOKENS.httpClient) http: HttpClient) {
    this.http = http
  }

  /** Все опубликованные маски. */
  list(signal: AbortSignal): Promise<ShowroomList> {
    return this.http.get('/api/showrooms', showroomListSchema, signal)
  }

  /** Одна маска вместе со ссылкой на модель. */
  get(id: string, signal: AbortSignal): Promise<Showroom> {
    return this.http.get(`/api/showrooms/${encodeURIComponent(id)}`, showroomSchema, signal)
  }
}
