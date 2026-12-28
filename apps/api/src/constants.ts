import { HttpStatus } from '@nestjs/common'

import type { ErrorCode } from '@maskshowroom/contracts/errors'

/** Код ответа HTTP для каждого кода ошибки из контракта. */
export const STATUS_BY_CODE = {
  validation_failed: HttpStatus.BAD_REQUEST,
  unauthorized: HttpStatus.UNAUTHORIZED,
  invalid_credentials: HttpStatus.UNAUTHORIZED,
  origin_forbidden: HttpStatus.FORBIDDEN,
  not_found: HttpStatus.NOT_FOUND,
  too_many_requests: HttpStatus.TOO_MANY_REQUESTS,
  payload_too_large: HttpStatus.PAYLOAD_TOO_LARGE,
  link_invalid: HttpStatus.FORBIDDEN,
  link_expired: HttpStatus.FORBIDDEN,
  model_not_glb: HttpStatus.UNPROCESSABLE_ENTITY,
  model_corrupted: HttpStatus.UNPROCESSABLE_ENTITY,
  model_external_reference: HttpStatus.UNPROCESSABLE_ENTITY,
  model_unsupported: HttpStatus.UNPROCESSABLE_ENTITY,
  preview_invalid: HttpStatus.UNPROCESSABLE_ENTITY,
  internal: HttpStatus.INTERNAL_SERVER_ERROR,
} as const satisfies Record<ErrorCode, HttpStatus>

/** Ошибки самого HTTP: неизвестный путь, битый JSON, большое тело, лимит. Остальные 4xx — `validation_failed`. */
export const ERROR_BY_STATUS: Partial<Record<number, { code: ErrorCode; message: string }>> = {
  [HttpStatus.UNAUTHORIZED]: { code: 'unauthorized', message: 'Sign in first' },
  [HttpStatus.NOT_FOUND]: { code: 'not_found', message: 'Not found' },
  [HttpStatus.PAYLOAD_TOO_LARGE]: { code: 'payload_too_large', message: 'The request is too large' },
  [HttpStatus.TOO_MANY_REQUESTS]: { code: 'too_many_requests', message: 'Too many requests, try again later' },
}
