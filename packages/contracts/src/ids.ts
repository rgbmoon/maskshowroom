import { z } from '#src/zod'

export const idSchema = z.uuid()

/** Строка без управляющих знаков: их не видно на странице, а NUL не принимает PostgreSQL. */
export const printableSchema = z.string().regex(/^\P{Cc}*$/u)

/** Хэш содержимого файла: 64 шестнадцатеричных знака в нижнем регистре. */
export const sha256Schema = z.string().regex(/^[\da-f]{64}$/)

export const idParamsSchema = z.strictObject({ id: idSchema })
export type IdParams = z.infer<typeof idParamsSchema>
