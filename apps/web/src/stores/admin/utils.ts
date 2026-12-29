import { ApiRequestError } from '#src/api/api-request-error'
import type { MaskFit } from '#src/stores/types'

import { FAILURE_REASON, FIT_FIELDS, REASON_BY_STATUS } from './constants'
import type { Failure, FitKey } from './types'

export const toFailure = (error: unknown): Failure => {
  if (!(error instanceof ApiRequestError)) return { reason: FAILURE_REASON.badAnswer, message: null, fields: [] }

  const { code, status, message, fields } = error
  if (code !== null) return { reason: code, message, fields: fields.map(({ path }) => path) }

  const reason =
    status === null
      ? FAILURE_REASON.network
      : ((REASON_BY_STATUS as ReadonlyMap<number, Failure['reason']>).get(status) ?? FAILURE_REASON.badAnswer)
  return { reason, message: null, fields: [] }
}

export const readFitValue = (fit: MaskFit, key: FitKey): number => {
  const { part, axis } = FIT_FIELDS[key]
  return part === 'scale' ? fit.scale : fit[part][axis]
}

export const withFitValue = (fit: MaskFit, key: FitKey, value: number): MaskFit => {
  const { part, axis } = FIT_FIELDS[key]
  if (part === 'scale') return { ...fit, scale: value }

  const values: MaskFit['offset'] = [...fit[part]]
  values[axis] = value
  return { ...fit, [part]: values }
}

export const isSameFit = (a: MaskFit, b: MaskFit): boolean =>
  Object.keys(FIT_FIELDS).every((key) => readFitValue(a, key as FitKey) === readFitValue(b, key as FitKey))
