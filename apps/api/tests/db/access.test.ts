import { Controller, Get, Post } from '@nestjs/common'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { session } from '#src/db/schema'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'

import { createTestApp } from './test-app'
import type { TestApp } from './test-app'

const ADMIN_PREFIX = '/api/admin'
const ID = '33333333-3333-4333-8333-333333333333'

/** Маршрут, автор которого забыл о защите. */
@Controller('admin/probe')
class ForgottenController {
  @Get()
  read(): string {
    return 'secret'
  }
}

@Controller('probe')
class ProbeController {
  @Post()
  write(): string {
    return 'done'
  }
}

describe('доступ', () => {
  let api: TestApp

  /** Все маршруты Express: список берётся из роутера, поэтому новый эндпоинт попадает в проверку сам. */
  const listRoutes = (): { method: string; path: string }[] => {
    const express = api.app.getHttpAdapter().getInstance()

    return express.router.stack.flatMap(({ route }) =>
      route ? route.stack.map(({ method }) => ({ method: method.toUpperCase(), path: route.path })) : []
    )
  }

  const expectUnauthorized = async (method: string, path: string): Promise<void> => {
    const response = await api.request(path, { method })
    const name = `${method} ${path}`

    expect(response.status, name).toBe(401)
    expect(response.headers.get('cache-control'), name).toBe('no-store')
    if (method !== 'HEAD') expect(apiErrorSchema.parse(await response.json()).code, name).toBe('unauthorized')
  }

  beforeAll(async () => {
    api = await createTestApp({ controllers: [ForgottenController, ProbeController] })
    await api.createAdmin()
  })

  afterAll(() => api?.close())

  it('каждый маршрут админ-панели без сессии отвечает 401', async () => {
    const routes = listRoutes().filter(({ path }) => path.startsWith(ADMIN_PREFIX))

    // Проверка обхода: он видит и обычные маршруты, и забытый
    expect(routes).toEqual(
      expect.arrayContaining([
        { method: 'DELETE', path: '/api/admin/showrooms/:id' },
        { method: 'GET', path: '/api/admin/probe' },
      ])
    )

    for (const { method, path } of routes) await expectUnauthorized(method, path.replace(/:\w+/g, ID))
  })

  it.each([
    ['GET', ADMIN_PREFIX],
    ['GET', `${ADMIN_PREFIX}/unknown`],
    ['POST', `${ADMIN_PREFIX}/unknown/path`],
    ['HEAD', `${ADMIN_PREFIX}/showrooms`],
    ['GET', '/API/Admin/showrooms'],
  ])('%s %s без сессии — 401', expectUnauthorized)

  it('с сессией неизвестный путь админ-панели — обычный 404', async () => {
    const response = await api.request(`${ADMIN_PREFIX}/unknown`, { cookie: await api.login() })

    expect(response.status).toBe(404)
  })

  it('изменяющий запрос принимается только со своего сайта', async () => {
    const { port } = new URL(api.url)
    const foreign = ['https://example.com', 'null', 'garbage', `http://127.0.0.1:${Number(port) + 1}`, null]

    for (const origin of foreign) {
      for (const [method, path] of [
        ['POST', '/api/probe'],
        ['POST', '/api/auth/login'],
        ['PUT', '/api/unknown'],
        ['PATCH', `${ADMIN_PREFIX}/showrooms/${ID}`],
        ['DELETE', `${ADMIN_PREFIX}/showrooms/${ID}`],
      ]) {
        const response = await api.request(path, { method, origin })

        expect(response.status, `${method} ${path} from ${origin}`).toBe(403)
        expect(apiErrorSchema.parse(await response.json()).code).toBe('origin_forbidden')
      }
    }

    expect((await api.request('/api/probe', { method: 'POST' })).status).toBe(201)
  })

  it('чтение Origin не требует', async () => {
    expect((await api.request('/api/showrooms', { origin: null })).status).toBe(200)
    expect((await api.request('/api/showrooms', { origin: 'https://example.com' })).status).toBe(200)
  })

  it('посетитель не получает ни cookie, ни сессии', async () => {
    await api.database.db.delete(session)

    for (const path of ['/api/showrooms', `/api/showrooms/${ID}`, '/api/health', '/api/auth/me', ADMIN_PREFIX]) {
      expect((await api.request(path)).headers.getSetCookie(), path).toEqual([])
    }

    expect(await api.database.db.$count(session)).toBe(0)
  })
})
