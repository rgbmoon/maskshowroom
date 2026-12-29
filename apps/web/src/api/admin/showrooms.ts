import { inject, injectable } from 'inversify'

import type { HttpClient } from '#src/api/http-client'
import { TOKENS } from '#src/tokens'
import { adminShowroomListSchema, adminShowroomSchema } from '@maskshowroom/contracts/showrooms'
import type {
  AdminShowroom,
  AdminShowroomList,
  CreateShowroomRequest,
  UpdateShowroomRequest,
} from '@maskshowroom/contracts/showrooms'

const PATH = '/api/admin/showrooms'

const pathOf = (id: string): string => `${PATH}/${encodeURIComponent(id)}`

/** Управление шоурумами. */
@injectable()
export class AdminShowroomsApi {
  private readonly http: HttpClient

  constructor(@inject(TOKENS.httpClient) http: HttpClient) {
    this.http = http
  }

  /** Все шоурумы, новые первыми. */
  list(signal: AbortSignal): Promise<AdminShowroomList> {
    return this.http.get(PATH, adminShowroomListSchema, signal)
  }

  /** Один шоурум вместе со ссылкой на модель. */
  get(id: string, signal: AbortSignal): Promise<AdminShowroom> {
    return this.http.get(pathOf(id), adminShowroomSchema, signal)
  }

  create(body: CreateShowroomRequest, signal: AbortSignal): Promise<AdminShowroom> {
    return this.http.request('POST', PATH, adminShowroomSchema, { signal, body })
  }

  update(id: string, body: UpdateShowroomRequest, signal: AbortSignal): Promise<AdminShowroom> {
    return this.http.request('PATCH', pathOf(id), adminShowroomSchema, { signal, body })
  }

  delete(id: string, signal: AbortSignal): Promise<void> {
    return this.http.command('DELETE', pathOf(id), { signal })
  }
}
