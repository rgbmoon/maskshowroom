import { z } from '#src/zod'

/** Ответ `GET /api/health`: 200, когда база отвечает, иначе 503. */
export const healthSchema = z.object({
  status: z.enum(['ok', 'unavailable']),
})

export type Health = z.infer<typeof healthSchema>
