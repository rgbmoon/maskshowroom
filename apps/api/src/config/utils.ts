import { z } from 'zod'

import type { AppConfig } from './types'

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
})

/** Проверяет окружение. Ошибка называет переменные, но не значения: в них бывают пароли. */
export const parseConfig = (env: Record<string, string | undefined>): AppConfig => {
  const result = envSchema.safeParse(env)

  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]

    throw new Error(`Invalid or missing environment variables: ${names.join(', ')}`)
  }

  return { databaseUrl: result.data.DATABASE_URL, port: result.data.PORT }
}

/** Читает окружение процесса. */
export const loadConfig = (): AppConfig => parseConfig(process.env)
