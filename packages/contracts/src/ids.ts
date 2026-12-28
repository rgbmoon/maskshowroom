import { z } from 'zod'

export const idSchema = z.uuid()

/** Хэш содержимого файла: 64 шестнадцатеричных знака в нижнем регистре. */
export const sha256Schema = z.string().regex(/^[\da-f]{64}$/)

export const idParamsSchema = z.strictObject({ id: idSchema })
export type IdParams = z.infer<typeof idParamsSchema>
