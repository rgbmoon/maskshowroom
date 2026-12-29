import { printableSchema } from '#src/ids'
import { z } from '#src/zod'

/** `POST /api/auth/login`. Пределы длины не дают считать argon2 от огромной строки. */
export const loginRequestSchema = z.strictObject({
  login: printableSchema.trim().min(1).max(64),
  password: z.string().min(1).max(256),
})

export type LoginRequest = z.infer<typeof loginRequestSchema>

/** Ответ `POST /api/auth/login` и `GET /api/auth/me`. */
export const sessionUserSchema = z.object({
  login: z.string(),
})

export type SessionUser = z.infer<typeof sessionUserSchema>
