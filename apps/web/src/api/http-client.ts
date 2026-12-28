import { inject, injectable } from 'inversify'

import { TOKENS } from '#src/tokens'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'

import { ApiRequestError } from './api-request-error'
import type { Fetch, ResponseSchema } from './types'

/** Запросы к API: ответ проверяется схемой, любой сбой, кроме отмены, становится `ApiRequestError`. */
@injectable()
export class HttpClient {
  private readonly fetch: Fetch

  constructor(@inject(TOKENS.fetch) fetch: Fetch) {
    this.fetch = fetch
  }

  /** GET-запрос: возвращает тело ответа, разобранное схемой. */
  async get<T>(path: string, schema: ResponseSchema<T>, signal: AbortSignal): Promise<T> {
    let response: Response
    try {
      response = await this.fetch(path, { headers: { Accept: 'application/json' }, signal })
    } catch (error) {
      // Отмену не заворачиваем: вызывающий отличает её от сбоя
      if (signal.aborted) throw error
      throw new ApiRequestError('Network request failed', { cause: error })
    }

    const { status } = response
    let body: unknown
    try {
      body = await response.json()
    } catch (error) {
      if (signal.aborted) throw error
      throw new ApiRequestError(`Cannot read JSON from the response (HTTP ${status})`, { status, cause: error })
    }

    if (!response.ok) {
      const failure = apiErrorSchema.safeParse(body)
      if (!failure.success) {
        throw new ApiRequestError(`Unexpected error response (HTTP ${status})`, { status, cause: failure.error })
      }
      throw new ApiRequestError(failure.data.message, { status, code: failure.data.code })
    }

    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      throw new ApiRequestError('Response does not match the contract', { status, cause: parsed.error })
    }
    return parsed.data
  }
}
