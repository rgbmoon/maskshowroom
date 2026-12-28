import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { AppModule } from '#src/app.module'
import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'
import { configureApp } from '#src/utils'
import { healthSchema } from '@maskshowroom/contracts/health'

import { createTestDatabase } from './test-database'
import type { TestDatabase } from './test-database'

describe('GET /api/health', () => {
  let database: TestDatabase
  let app: NestExpressApplication

  beforeAll(async () => {
    database = await createTestDatabase()

    const config: AppConfig = {
      databaseUrl: database.url,
      port: 0,
      sessionSecret: 'change-me-'.repeat(4),
      cookieSecure: false,
      storageDir: '/nonexistent',
    }
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(config)
      .compile()

    app = module.createNestApplication<NestExpressApplication>()
    configureApp(app)
    await app.listen(config.port, '127.0.0.1')
  })

  afterAll(async () => {
    await app?.close()
    await database?.drop()
  })

  it('отвечает 200, когда база доступна', async () => {
    const response = await fetch(`${await app.getUrl()}/api/health`)

    expect(response.status).toBe(200)
    expect(healthSchema.parse(await response.json())).toEqual({ status: 'ok' })
  })
})
