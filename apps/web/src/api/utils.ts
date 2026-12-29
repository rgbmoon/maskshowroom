import { apiErrorSchema } from '@maskshowroom/contracts/errors'

import { ApiRequestError } from './api-request-error'
import type { RawAnswer, ResponseSchema } from './types'

/** Разбирает тело ответа схемой. Отказ и тело не по контракту становятся `ApiRequestError`. */
export const parseAnswer = <T>(answer: RawAnswer, schema: ResponseSchema<T>): T => {
  assertSuccess(answer)

  const parsed = schema.safeParse(parseJson(answer))
  if (!parsed.success) {
    const { status } = answer
    throw new ApiRequestError('Response does not match the contract', { status, cause: parsed.error })
  }
  return parsed.data
}

/** Бросает `ApiRequestError`, если сервер ответил отказом. */
export const assertSuccess = (answer: RawAnswer): void => {
  const { status } = answer
  if (status >= 200 && status < 300) return

  const failure = apiErrorSchema.safeParse(parseJson(answer))
  if (!failure.success) {
    throw new ApiRequestError(`Unexpected error response (HTTP ${status})`, { status, cause: failure.error })
  }
  const { message, code, fields } = failure.data
  throw new ApiRequestError(message, { status, code, fields })
}

const parseJson = ({ status, text }: RawAnswer): unknown => {
  try {
    return JSON.parse(text) as unknown
  } catch (error) {
    throw new ApiRequestError(`Cannot read JSON from the response (HTTP ${status})`, { status, cause: error })
  }
}
