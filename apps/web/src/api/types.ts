import type { ErrorCode } from '@maskshowroom/contracts/errors'

export type { Fetch } from '#src/types'

/** Схема ответа: подходит любая zod-схема из контрактов. */
export type ResponseSchema<T> = {
  safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: Error }
}

export type ApiRequestErrorDetails = {
  status?: number
  code?: ErrorCode
  cause?: unknown
}
