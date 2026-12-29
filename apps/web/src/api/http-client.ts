import { inject, injectable } from 'inversify'

import { TOKENS } from '#src/tokens'

import { ApiRequestError } from './api-request-error'
import type { Fetch, HttpMethod, RawAnswer, RequestOptions, ResponseSchema } from './types'
import { assertSuccess, parseAnswer } from './utils'

/** Запросы к API: ответ проверяется схемой, любой сбой, кроме отмены, становится `ApiRequestError`. */
@injectable()
export class HttpClient {
  private readonly fetch: Fetch

  constructor(@inject(TOKENS.fetch) fetch: Fetch) {
    this.fetch = fetch
  }

  /** GET-запрос: возвращает тело ответа, разобранное схемой. */
  async get<T>(path: string, schema: ResponseSchema<T>, signal: AbortSignal): Promise<T> {
    return this.request('GET', path, schema, { signal })
  }

  /** Запрос, на который сервер отвечает телом по схеме. */
  async request<T>(method: HttpMethod, path: string, schema: ResponseSchema<T>, options: RequestOptions): Promise<T> {
    return parseAnswer(await this.send(method, path, options), schema)
  }

  /** Запрос, в успешном ответе которого тела нет. */
  async command(method: HttpMethod, path: string, options: RequestOptions): Promise<void> {
    assertSuccess(await this.send(method, path, options))
  }

  private async send(method: HttpMethod, path: string, { signal, body }: RequestOptions): Promise<RawAnswer> {
    const hasBody = body !== undefined
    try {
      const response = await this.fetch(path, {
        method,
        headers: { Accept: 'application/json', ...(hasBody && { 'Content-Type': 'application/json' }) },
        ...(hasBody && { body: JSON.stringify(body) }),
        signal,
      })
      return { status: response.status, text: await response.text() }
    } catch (error) {
      // Отмену не заворачиваем: вызывающий отличает её от сбоя
      if (signal.aborted) throw error
      throw new ApiRequestError('Network request failed', { cause: error })
    }
  }
}
