import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ModuleMetadata } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'

import { AppModule } from '#src/app.module'
import { PasswordHasher } from '#src/auth/password-hasher'
import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'
import { adminUsers } from '#src/db/schema'
import { CLOCK } from '#src/models/constants'
import type { Clock } from '#src/models/types'
import { configureApp } from '#src/utils'

import { createTestDatabase } from './test-database'
import type { TestDatabase } from './test-database'

export const CREDENTIALS = { login: 'admin', password: 'change-me-please' }

interface RequestOptions {
  method?: string
  /** Байты уходят как есть, остальное — как JSON. */
  body?: unknown
  cookie?: string
  /** По умолчанию — свой сайт, `null` — заголовка нет. */
  origin?: string | null
  headers?: Record<string, string>
}

export interface TestApp {
  app: NestExpressApplication
  database: TestDatabase
  url: string
  storageDir: string
  request: (path: string, options?: RequestOptions) => Promise<Response>
  /** Создаёт администратора и возвращает его id. */
  createAdmin: (credentials?: typeof CREDENTIALS) => Promise<string>
  /** Входит с отдельного адреса, чтобы не расходовать чужой лимит, и возвращает cookie. */
  login: (credentials?: typeof CREDENTIALS) => Promise<string>
  close: () => Promise<void>
}

/** Значение cookie сессии в виде `имя=значение`: его шлют обратно в заголовке `Cookie`. */
export const cookieOf = (response: Response): string => response.headers.getSetCookie().join('').split(';')[0]

interface TestAppOptions extends Pick<ModuleMetadata, 'controllers'> {
  cookieSecure?: boolean
  /** Замена проверки пароля: останавливает вход посередине. */
  hasher?: Pick<PasswordHasher, 'hash' | 'verify'>
  now?: Clock
}

/** Поднимает всё приложение на своей базе. */
export const createTestApp = async ({
  cookieSecure = false,
  controllers,
  hasher = new PasswordHasher(),
  now = Date.now,
}: TestAppOptions = {}): Promise<TestApp> => {
  const database = await createTestDatabase()
  const config: AppConfig = {
    databaseUrl: database.url,
    port: 0,
    sessionSecret: 'change-me-'.repeat(4),
    cookieSecure,
    storageDir: join(tmpdir(), `maskshowroom-${randomUUID()}`),
  }
  const module = await Test.createTestingModule({ imports: [AppModule], controllers })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(PasswordHasher)
    .useValue(hasher)
    .overrideProvider(CLOCK)
    .useValue(now)
    .compile()
  const app = module.createNestApplication<NestExpressApplication>({ logger: ['error', 'warn'] })

  configureApp(app)
  await app.listen(config.port, '127.0.0.1')

  const url = await app.getUrl()

  const request: TestApp['request'] = (path, { method, body, cookie, origin = url, headers } = {}) =>
    fetch(`${url}${path}`, {
      method,
      headers: {
        ...(origin === null ? {} : { Origin: origin }),
        ...(cookie === undefined ? {} : { Cookie: cookie }),
        ...(body === undefined || body instanceof Uint8Array ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body),
    })

  return {
    app,
    database,
    url,
    storageDir: config.storageDir,
    request,
    createAdmin: async ({ login, password } = CREDENTIALS) => {
      const passwordHash = await new PasswordHasher().hash(password)
      const [{ id }] = await database.db.insert(adminUsers).values({ login, passwordHash }).returning()

      return id
    },
    login: async (credentials = CREDENTIALS) => {
      const response = await request('/api/auth/login', {
        method: 'POST',
        body: credentials,
        headers: { 'X-Forwarded-For': '192.0.2.1' },
      })
      // Сессия записывается второй раз уже после заголовков, перед концом ответа
      await response.arrayBuffer()

      if (response.status !== 200) throw new Error(`Login failed: ${response.status}`)

      return cookieOf(response)
    },
    close: async () => {
      await app.close()
      await rm(config.storageDir, { recursive: true, force: true })
      await database.drop()
    },
  }
}
