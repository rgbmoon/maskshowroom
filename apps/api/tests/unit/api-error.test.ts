import { Body, Controller, Get, Logger, Post } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DomainError } from '#src/domain-error'
import { configureApp } from '#src/utils'
import { ZodPipe } from '#src/zod.pipe'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'
import { createShowroomRequestSchema } from '@maskshowroom/contracts/showrooms'

@Controller('probe')
class ProbeController {
  @Get('domain')
  domain(): never {
    throw new DomainError('link_expired', 'The link has expired')
  }

  @Get('crash')
  crash(): never {
    throw new Error('password=change-me')
  }

  @Get('query')
  query(): never {
    throw new Error('Failed query, params: private title', { cause: new Error('connection lost') })
  }

  @Post()
  create(@Body(new ZodPipe(createShowroomRequestSchema)) body: unknown): unknown {
    return body
  }
}

describe('ошибки API', () => {
  let app: NestExpressApplication
  let url: string

  /** Код ответа и тело, разобранное схемой: чужой формат роняет тест. */
  const request = async (path: string, init?: RequestInit) => {
    const response = await fetch(`${url}${path}`, init)

    return { status: response.status, error: apiErrorSchema.parse(await response.json()) }
  }

  const post = (body: string) =>
    request('/api/probe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })

  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [ProbeController] }).compile()

    app = module.createNestApplication<NestExpressApplication>({ logger: false })
    configureApp(app)
    await app.listen(0, '127.0.0.1')
    url = await app.getUrl()
  })

  afterAll(() => app.close())

  it('доменная ошибка получает код ответа по своему коду', async () => {
    expect(await request('/api/probe/domain')).toEqual({
      status: 403,
      error: { code: 'link_expired', message: 'The link has expired' },
    })
  })

  it('непредвиденная ошибка не раскрывает текст', async () => {
    expect(await request('/api/probe/crash')).toEqual({
      status: 500,
      error: { code: 'internal', message: 'Something went wrong' },
    })
  })

  it('в лог идёт причина сбоя, а не параметры запроса к базе', async () => {
    const lines: string[] = []

    Logger.overrideLogger({ log: () => {}, warn: () => {}, error: (message: unknown) => lines.push(String(message)) })

    try {
      expect((await request('/api/probe/query')).status).toBe(500)
    } finally {
      Logger.overrideLogger(false)
    }

    expect(lines.join()).toContain('connection lost')
    expect(lines.join()).not.toContain('private title')
  })

  it('неизвестный путь отвечает по контракту', async () => {
    expect(await request('/api/unknown')).toMatchObject({ status: 404, error: { code: 'not_found' } })
  })

  it('неверное поле названо в ответе', async () => {
    const { status, error } = await post(JSON.stringify({ title: '', modelId: '33333333-3333-4333-8333-333333333333' }))

    expect(status).toBe(400)
    expect(error.code).toBe('validation_failed')
    expect(error.fields?.map(({ path }) => path)).toEqual(['title'])
  })

  it('битый JSON и слишком большое тело — ошибки клиента', async () => {
    expect(await post('{')).toMatchObject({ status: 400, error: { code: 'validation_failed' } })
    expect(await post(JSON.stringify({ title: 'a'.repeat(200_000) }))).toMatchObject({
      status: 413,
      error: { code: 'payload_too_large' },
    })
  })
})
