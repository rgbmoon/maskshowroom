import type { ErrorCode, FieldIssue } from '@maskshowroom/contracts/errors'

/** Ожидаемый отказ предметной области. Код ответа HTTP по `code` выбирает `ApiErrorFilter`. */
export class DomainError extends Error {
  override readonly name = 'DomainError'
  readonly code: ErrorCode
  /** Ошибки полей: только у `validation_failed`. */
  readonly fields: FieldIssue[] | undefined

  constructor(code: ErrorCode, message: string, fields?: FieldIssue[]) {
    super(message)
    this.code = code
    this.fields = fields
  }
}
