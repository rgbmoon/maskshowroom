import type { ErrorCode } from '@maskshowroom/contracts/errors'

/** Та часть `fetch`, которой пользуется клиент API. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

/** Схема ответа: подходит любая zod-схема из контрактов. */
export type ResponseSchema<T> = {
  safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: Error }
}

export type ApiRequestErrorDetails = {
  status?: number
  code?: ErrorCode
  cause?: unknown
}
