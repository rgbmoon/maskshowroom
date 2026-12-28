import type { ApiError } from '#src/errors'

export const NOT_FOUND_FIXTURE: ApiError = { code: 'not_found', message: 'Not found' }
export const UNAUTHORIZED_FIXTURE: ApiError = { code: 'unauthorized', message: 'Sign in first' }

export const VALIDATION_FAILED_FIXTURE: ApiError = {
  code: 'validation_failed',
  message: 'Check the fields',
  fields: [{ path: 'title', message: 'Too small' }],
}
