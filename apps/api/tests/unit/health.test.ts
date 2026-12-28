import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { HealthController } from '#src/health/health.controller'
import { HealthRepository } from '#src/health/health.repository'
import { HealthService } from '#src/health/health.service'
import { configureApp } from '#src/utils'
import { healthSchema } from '@maskshowroom/contracts/health'

describe('GET /api/health без базы', () => {
  let app: NestExpressApplication

  beforeEach(async () => {
    const ping = () => Promise.reject(new Error('connection refused'))
    const module = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [HealthService, { provide: HealthRepository, useValue: { ping } }],
    }).compile()

    app = module.createNestApplication<NestExpressApplication>({ logger: false })
    configureApp(app)
    await app.listen(0, '127.0.0.1')
  })

  afterEach(() => app.close())

  it('отвечает 503 и телом по контракту', async () => {
    const response = await fetch(`${await app.getUrl()}/api/health`)

    expect(response.status).toBe(503)
    expect(healthSchema.parse(await response.json())).toEqual({ status: 'unavailable' })
    expect(response.headers.has('x-powered-by')).toBe(false)
  })
})
