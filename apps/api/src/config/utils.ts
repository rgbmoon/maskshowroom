import { z } from 'zod'
import type { ZodType } from 'zod'

import type { AppConfig } from './types'

type Env = Record<string, string | undefined>

const databaseSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
})

const appSchema = databaseSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SESSION_SECRET: z.string().min(32),
  COOKIE_SECURE: z.stringbool({ truthy: ['true'], falsy: ['false'] }).default(true),
})

/** Проверяет окружение. Ошибка называет переменные, но не значения: в них бывают пароли. */
const parseEnv = <T>(schema: ZodType<T>, env: Env): T => {
  const result = schema.safeParse(env)

  if (result.success) return result.data

  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]

  throw new Error(`Invalid or missing environment variables: ${names.join(', ')}`)
}

export const parseConfig = (env: Env): AppConfig => {
  const { DATABASE_URL, PORT, SESSION_SECRET, COOKIE_SECURE } = parseEnv(appSchema, env)

  return { databaseUrl: DATABASE_URL, port: PORT, sessionSecret: SESSION_SECRET, cookieSecure: COOKIE_SECURE }
}

/** Читает окружение процесса. */
export const loadConfig = (): AppConfig => parseConfig(process.env)

/** Адрес базы для команд, которым остальное окружение не нужно: миграции, создание администратора. */
export const loadDatabaseUrl = (): string => parseEnv(databaseSchema, process.env).DATABASE_URL
