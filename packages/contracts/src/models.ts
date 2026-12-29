import { idSchema, sha256Schema } from '#src/ids'
import { z } from '#src/zod'

/** Цвет комнаты вокруг маски, `#rrggbb`. Сервер считает его по текстурам модели при загрузке. */
export const roomColorSchema = z.string().regex(/^#[\da-f]{6}$/)

const offsetMm = z.number().min(-200).max(200)
const degrees = z.number().min(-180).max(180)

/**
 * Поправки к автоматической посадке маски на лицо фигуры. Оси — у точки лица: X вбок, Y вверх, Z вперёд. Автоматика
 * ошибается на рогах, ушах и бороде: габариты растут, а глаза остаются на месте.
 *
 * Порядок: модель поворачивается, автоматика сажает её по габаритам уже повёрнутой, поверх посадки применяются масштаб
 * вокруг точки лица и сдвиг.
 */
export const maskFitSchema = z.strictObject({
  /** Множитель к автоматическому масштабу. */
  scale: z.number().min(0.25).max(4),
  /** Сдвиг в миллиметрах. */
  offset: z.tuple([offsetMm, offsetMm, offsetMm]),
  /** Поворот модели до посадки, в градусах, углы Эйлера в порядке XYZ. */
  rotation: z.tuple([degrees, degrees, degrees]),
})

export type MaskFit = z.infer<typeof maskFitSchema>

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

/** Лёгкая версия: маске не нужна, готова или не получилась без порчи формы. */
const lightReportSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('not_needed') }),
  z.object({ status: z.literal('made'), triangles: z.int().positive(), sizeBytes: z.int().positive() }),
  z.object({
    status: z.literal('failed'),
    /** До скольких треугольников автору надо уменьшить сетку самому. */
    targetTriangles: z.int().positive(),
  }),
])

/** Что сервер узнал о маске и что поправил при загрузке. Видит только админ-панель, фразы составляет она. */
export const modelReportSchema = z.object({
  /** Полная версия: треугольники сцены и вес файла. */
  triangles: z.int().positive(),
  sizeBytes: z.int().positive(),
  /** Текстуры полной версии: сколько всего, сколько уменьшили и до какой стороны. */
  textures: z.object({
    total: z.int().nonnegative(),
    resized: z.int().nonnegative(),
    maxSide: z.int().positive(),
  }),
  light: lightReportSchema,
})

export type ModelReport = z.infer<typeof modelReportSchema>

/** Поля модели, которые получает только админ-панель. */
export const adminModelShape = {
  model: modelLinkSchema,
  /** Версия для телефона. `null`, если она не нужна или не получилась. */
  lightModel: modelLinkSchema.nullable(),
  /** `null` у моделей, загруженных до появления отчёта. */
  report: modelReportSchema.nullable(),
}

/** Ответ `POST /api/admin/models`: ссылки нужны панели для предпросмотра до сохранения шоурума. */
export const uploadedModelSchema = z.object({ id: idSchema, roomColor: roomColorSchema, ...adminModelShape })

export type UploadedModel = z.infer<typeof uploadedModelSchema>

/** Ответ `PUT /api/admin/models/:id/preview`. */
export const uploadedPreviewSchema = z.object({
  previewUrl: z.string().min(1),
})

export type UploadedPreview = z.infer<typeof uploadedPreviewSchema>

/** Ответ `PUT /api/admin/models/:id/cutout`. */
export const uploadedCutoutSchema = z.object({
  cutoutUrl: z.string().min(1),
})

export type UploadedCutout = z.infer<typeof uploadedCutoutSchema>
