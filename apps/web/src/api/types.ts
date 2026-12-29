import type { ErrorCode, FieldIssue } from '@maskshowroom/contracts/errors'

export type { Fetch } from '#src/types'

/** Схема ответа: подходит любая zod-схема из контрактов. */
export type ResponseSchema<T> = {
  safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: Error }
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE'

/** Ответ сервера до разбора. */
export type RawAnswer = { status: number; text: string }

export type RequestOptions = {
  signal: AbortSignal
  /** Уходит в JSON. */
  body?: unknown
}

export type ApiRequestErrorDetails = {
  status?: number
  code?: ErrorCode
  fields?: FieldIssue[]
  cause?: unknown
}
