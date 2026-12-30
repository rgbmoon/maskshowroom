import { z } from 'zod'
import type { ZodType } from 'zod'

import type { AppConfig } from './types'

type Env = Record<string, string | undefined>

const databaseSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
})

const sourceSchema = databaseSchema.extend({
  // Относительный путь зависел бы от каталога запуска
  STORAGE_DIR: z.string().startsWith('/'),
})

const appSchema = sourceSchema.extend({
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
  const { DATABASE_URL, PORT, SESSION_SECRET, COOKIE_SECURE, STORAGE_DIR } = parseEnv(appSchema, env)

  return {
    databaseUrl: DATABASE_URL,
    port: PORT,
    sessionSecret: SESSION_SECRET,
    cookieSecure: COOKIE_SECURE,
    storageDir: STORAGE_DIR,
  }
}

/** Читает окружение процесса. */
export const loadConfig = (): AppConfig => parseConfig(process.env)

/** Адрес базы для команд, которым остальное окружение не нужно: миграции, создание администратора. */
export const loadDatabaseUrl = (): string => parseEnv(databaseSchema, process.env).DATABASE_URL

/** База и каталог файлов: команде, которая только читает маски, секреты сайта не нужны. */
export const loadMaskSource = (): Pick<AppConfig, 'databaseUrl' | 'storageDir'> => {
  const { DATABASE_URL, STORAGE_DIR } = parseEnv(sourceSchema, process.env)

  return { databaseUrl: DATABASE_URL, storageDir: STORAGE_DIR }
}
