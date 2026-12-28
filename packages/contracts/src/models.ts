import { z } from 'zod'

import { idSchema, sha256Schema } from '#src/ids'

/** Цвет комнаты вокруг маски, `#rrggbb`. Сервер считает его по текстурам модели при загрузке. */
export const roomColorSchema = z.string().regex(/^#[\da-f]{6}$/)

/** Временная ссылка на GLB: после `expiresAt` сервер отвечает 403. */
export const modelLinkSchema = z.object({
  url: z.string().min(1),
  expiresAt: z.iso.datetime(),
  sizeBytes: z.int().positive(),
})

export type ModelLink = z.infer<typeof modelLinkSchema>

/** Параметры пути `GET /api/models/:sha256` и `GET /api/previews/:sha256`. */
export const fileParamsSchema = z.strictObject({ sha256: sha256Schema })
export type FileParams = z.infer<typeof fileParamsSchema>

/** Запрос `GET /api/models/:sha256`: срок в секундах Unix и подпись HMAC-SHA256. */
export const modelLinkQuerySchema = z.strictObject({
  expires: z
    .string()
    .regex(/^\d{1,12}$/)
    .transform(Number),
  signature: z.string().regex(/^[\w-]{43}$/),
})

export type ModelLinkQuery = z.infer<typeof modelLinkQuerySchema>

/** Ответ `POST /api/admin/models`: ссылка нужна панели для предпросмотра до сохранения шоурума. */
export const uploadedModelSchema = z.object({
  id: idSchema,
  roomColor: roomColorSchema,
  model: modelLinkSchema,
})

export type UploadedModel = z.infer<typeof uploadedModelSchema>

/** Ответ `PUT /api/admin/models/:id/preview`. */
export const uploadedPreviewSchema = z.object({
  previewUrl: z.string().min(1),
})

export type UploadedPreview = z.infer<typeof uploadedPreviewSchema>
