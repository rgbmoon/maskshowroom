import { TITLE_MAX_LENGTH } from '#src/constants'
import { idSchema, printableSchema } from '#src/ids'
import { adminModelShape, maskFitSchema, modelLinkSchema, roomColorSchema } from '#src/models'
import { z } from '#src/zod'

const titleSchema = printableSchema.trim().min(1).max(TITLE_MAX_LENGTH)

/** Маска в каталоге. Ссылки на модель здесь нет: каталог целиком не должен раздавать все модели разом. */
export const showroomSummarySchema = z.object({
  id: idSchema,
  title: z.string(),
  /** `null`, пока миниатюру не сняли. */
  previewUrl: z.string().nullable(),
  /** Маска на прозрачном фоне для ряда масок. `null`, пока её не сняли. */
  cutoutUrl: z.string().nullable(),
  /** Плитка каталога красится сразу, не дожидаясь миниатюры и модели. */
  roomColor: roomColorSchema,
})

export type ShowroomSummary = z.infer<typeof showroomSummarySchema>

/** Ответ `GET /api/showrooms`. */
export const showroomListSchema = z.object({ items: z.array(showroomSummarySchema) })
export type ShowroomList = z.infer<typeof showroomListSchema>

/** Ответ `GET /api/showrooms/:id`. */
export const showroomSchema = showroomSummarySchema.extend({
  model: modelLinkSchema,
  /** Версия для телефона. `null` — и телефону достаётся полная. */
  lightModel: modelLinkSchema.nullable(),
  fit: maskFitSchema,
})
export type Showroom = z.infer<typeof showroomSchema>

/** Запись в списке админ-панели. */
export const adminShowroomSummarySchema = showroomSummarySchema.extend({
  modelId: idSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})

export type AdminShowroomSummary = z.infer<typeof adminShowroomSummarySchema>

/** Ответ `GET /api/admin/showrooms`. */
export const adminShowroomListSchema = z.object({ items: z.array(adminShowroomSummarySchema) })
export type AdminShowroomList = z.infer<typeof adminShowroomListSchema>

/** Ответ `GET`, `PATCH /api/admin/showrooms/:id` и `POST /api/admin/showrooms`. */
export const adminShowroomSchema = adminShowroomSummarySchema.extend({ ...adminModelShape, fit: maskFitSchema })
export type AdminShowroom = z.infer<typeof adminShowroomSchema>

export const createShowroomRequestSchema = z.strictObject({
  title: titleSchema,
  modelId: idSchema,
  /** Без поля новая запись получает посадку без поправок, а изменяемая сохраняет прежнюю. */
  fit: maskFitSchema.optional(),
})

export type CreateShowroomRequest = z.infer<typeof createShowroomRequestSchema>

/** Тело `PUT /api/admin/showrooms/:id`: запись другого сайта целиком. Время создания задаёт её место в списке. */
export const putShowroomRequestSchema = createShowroomRequestSchema.extend({
  fit: maskFitSchema,
  createdAt: z.iso.datetime(),
})

export type PutShowroomRequest = z.infer<typeof putShowroomRequestSchema>

export const updateShowroomRequestSchema = createShowroomRequestSchema
  .partial()
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), 'Nothing to update')

export type UpdateShowroomRequest = z.infer<typeof updateShowroomRequestSchema>
