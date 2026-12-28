import type { ErrorCode } from '@maskshowroom/contracts/errors'

import type { ApiRequestErrorDetails } from './types'

/** Неудачный запрос к API. */
export class ApiRequestError extends Error {
  override readonly name = 'ApiRequestError'
  /** `null`, если ответа не было. */
  readonly status: number | null
  /** `null`, если сервер не прислал ошибку по контракту. */
  readonly code: ErrorCode | null

  constructor(message: string, { status, code, cause }: ApiRequestErrorDetails = {}) {
    super(message, { cause })
    this.status = status ?? null
    this.code = code ?? null
  }
}
