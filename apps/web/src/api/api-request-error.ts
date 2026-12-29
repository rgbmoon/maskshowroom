import type { ErrorCode, FieldIssue } from '@maskshowroom/contracts/errors'

import type { ApiRequestErrorDetails } from './types'

/** Неудачный запрос к API. */
export class ApiRequestError extends Error {
  override readonly name = 'ApiRequestError'
  /** `null`, если ответа не было. */
  readonly status: number | null
  /** `null`, если сервер не прислал ошибку по контракту. */
  readonly code: ErrorCode | null
  /** Поля, которые не прошли проверку на сервере. */
  readonly fields: readonly FieldIssue[]

  constructor(message: string, { status, code, fields, cause }: ApiRequestErrorDetails = {}) {
    super(message, { cause })
    this.status = status ?? null
    this.code = code ?? null
    this.fields = fields ?? []
  }
}
