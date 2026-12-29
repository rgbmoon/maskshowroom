import { z } from '#src/zod'

/** Коды ошибок API: по ним веб выбирает текст, сообщение сервера посетителю не показываем. */
export const ERROR_CODE = {
  validationFailed: 'validation_failed',
  unauthorized: 'unauthorized',
  invalidCredentials: 'invalid_credentials',
  originForbidden: 'origin_forbidden',
  notFound: 'not_found',
  tooManyRequests: 'too_many_requests',
  payloadTooLarge: 'payload_too_large',
  linkInvalid: 'link_invalid',
  linkExpired: 'link_expired',
  modelNotGlb: 'model_not_glb',
  modelCorrupted: 'model_corrupted',
  modelExternalReference: 'model_external_reference',
  modelUnsupported: 'model_unsupported',
  previewInvalid: 'preview_invalid',
  internal: 'internal',
} as const

export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE]

const fieldIssueSchema = z.object({
  /** Путь к полю через точку. */
  path: z.string(),
  message: z.string(),
})

export type FieldIssue = z.infer<typeof fieldIssueSchema>

/** Тело любого ответа с ошибкой. `fields` есть только у `validation_failed`. */
export const apiErrorSchema = z.object({
  code: z.enum(ERROR_CODE),
  message: z.string(),
  fields: z.array(fieldIssueSchema).optional(),
})

export type ApiError = z.infer<typeof apiErrorSchema>
