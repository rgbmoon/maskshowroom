import type { ModelLoadErrorDetails } from './types'

/** Модель не скачалась или не разобралась. */
export class ModelLoadError extends Error {
  override readonly name = 'ModelLoadError'
  /** Код ответа HTTP; `null`, если сбой не в ответе сервера. */
  readonly status: number | null

  constructor(message: string, { status, cause }: ModelLoadErrorDetails = {}) {
    super(message, { cause })
    this.status = status ?? null
  }
}
