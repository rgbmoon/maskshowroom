import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { AdminUsersRepository } from '#src/auth/admin-users.repository'
import { PasswordHasher } from '#src/auth/password-hasher'
import { adminUsers, session } from '#src/db/schema'
import { sessionUserSchema } from '@maskshowroom/contracts/auth'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'

import { CREDENTIALS, cookieOf, createTestApp } from './test-app'
import type { TestApp } from './test-app'

describe('вход', () => {
  let api: TestApp
  let adminId: string
  let address = 0

  /** Каждая попытка — с нового адреса: лимит проверяется отдельно. */
  const login = async (body: unknown = CREDENTIALS, options: { cookie?: string; from?: string } = {}) => {
    address += 1

    const response = await api.request('/api/auth/login', {
      method: 'POST',
      body,
      cookie: options.cookie,
      headers: { 'X-Forwarded-For': options.from ?? `203.0.113.${address}` },
    })
    // Заголовки приходят раньше, чем express-session второй раз запишет сессию: эта запись вернула бы ей прежний срок
    await response.clone().arrayBuffer()

    return response
  }

  const statusOf = async (path: string, cookie?: string) => (await api.request(path, { cookie })).status

  beforeAll(async () => {
    api = await createTestApp()
  })

  beforeEach(async () => {
    await api.database.db.delete(session)
    await api.database.db.delete(adminUsers)
    adminId = await api.createAdmin()
  })

  afterAll(() => api?.close())

  it('впускает по паролю, логин — без учёта регистра', async () => {
    const response = await login({ ...CREDENTIALS, login: ' ADMIN ' })

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(sessionUserSchema.parse(await response.json())).toEqual({ login: 'admin' })

    const me = await api.request('/api/auth/me', { cookie: cookieOf(response) })

    expect(me.status).toBe(200)
    expect(me.headers.get('cache-control')).toBe('no-store')
    expect(sessionUserSchema.parse(await me.json())).toEqual({ login: 'admin' })
  })

  it('отвечает одинаково на неизвестный логин и неверный пароль, cookie не выдаёт', async () => {
    const answers = await Promise.all(
      [
        { ...CREDENTIALS, login: 'nobody' },
        { ...CREDENTIALS, password: 'wrong-password' },
      ].map(async (body) => {
        const response = await login(body)
        // Различаются только дата и хэш тела, который от него и зависит
        const headers = [...response.headers].filter(([name]) => name !== 'date')

        return { status: response.status, headers, body: apiErrorSchema.parse(await response.json()) }
      })
    )

    expect(answers[0]).toMatchObject({ status: 401, body: { code: 'invalid_credentials' } })
    expect(answers[1]).toEqual(answers[0])
    expect(answers[0].headers.map(([name]) => name)).not.toContain('set-cookie')
  })

  it('cookie сессии закрыта от скриптов и чужих сайтов и живёт семь дней', async () => {
    const response = await login()
    const attributes = response.headers.getSetCookie()[0].split('; ').slice(1)

    expect(attributes).toEqual(expect.arrayContaining(['Path=/', 'HttpOnly', 'SameSite=Lax']))
    expect(attributes).not.toContain('Secure')

    const [expires] = attributes.filter((attribute) => attribute.startsWith('Expires='))
    const lifetime = Date.parse(expires.slice('Expires='.length)) - Date.parse(response.headers.get('date') ?? '')

    // Обе даты округлены до секунды
    expect(Math.abs(lifetime - 7 * 24 * 60 * 60 * 1000)).toBeLessThanOrEqual(2000)
  })

  it('при входе меняет id сессии, а старая перестаёт работать', async () => {
    const before = cookieOf(await login())
    const after = cookieOf(await login(CREDENTIALS, { cookie: before }))

    expect(after).not.toBe('')
    expect(after).not.toBe(before)
    expect(await statusOf('/api/auth/me', before)).toBe(401)
    expect(await statusOf('/api/auth/me', after)).toBe(200)
  })

  it('после выхода cookie погашена, а её копия не работает', async () => {
    const cookie = cookieOf(await login())
    const response = await api.request('/api/auth/logout', { method: 'POST', cookie })

    expect(response.status).toBe(204)
    expect(response.headers.getSetCookie()[0]).toContain('Expires=Thu, 01 Jan 1970')
    expect(await statusOf('/api/auth/me', cookie)).toBe(401)
    expect(await api.database.db.$count(session)).toBe(0)
  })

  it('выход без сессии — тоже 204', async () => {
    expect((await api.request('/api/auth/logout', { method: 'POST' })).status).toBe(204)
  })

  it('не принимает просроченную и поддельную сессию', async () => {
    const cookie = cookieOf(await login())

    expect(await statusOf('/api/auth/me', `${cookie.slice(0, -4)}AAAA`)).toBe(401)
    await api.database.db.update(session).set({ expire: new Date(0) })
    expect(await statusOf('/api/auth/me', cookie)).toBe(401)
  })

  it('запросы не продлевают сессию', async () => {
    const cookie = cookieOf(await login())
    const readExpire = () => api.database.db.select({ expire: session.expire }).from(session)
    const expire = new Date('2100-01-01T00:00:00.000Z')

    await api.database.db.update(session).set({ expire })
    expect(await statusOf('/api/auth/me', cookie)).toBe(200)
    expect(await readExpire()).toEqual([{ expire }])
  })

  it('сессия хранит отпечаток вместо хэша пароля и без отпечатка не действует', async () => {
    const cookie = cookieOf(await login())
    const [{ sess }] = await api.database.db.select({ sess: session.sess }).from(session)

    expect(sess).toMatchObject({ adminId, passwordFingerprint: expect.stringMatching(/^[\da-f]{64}$/) as unknown })
    expect(JSON.stringify(sess)).not.toContain('$argon2')

    await api.database.db.update(session).set({ sess: sql`(${session.sess}::jsonb - 'passwordFingerprint')::json` })
    expect(await statusOf('/api/auth/me', cookie)).toBe(401)
    expect(await statusOf('/api/admin/showrooms', cookie)).toBe(401)
  })

  it('удалённый администратор теряет доступ сразу', async () => {
    const cookie = cookieOf(await login())

    expect(await statusOf('/api/admin/showrooms', cookie)).toBe(200)
    await api.database.db.delete(adminUsers).where(eq(adminUsers.id, adminId))
    expect(await statusOf('/api/admin/showrooms', cookie)).toBe(401)
    expect(await statusOf('/api/auth/me', cookie)).toBe(401)
  })

  it('после десяти попыток отвечает 429, а другой адрес за прокси не страдает', async () => {
    const statuses: number[] = []

    for (let attempt = 0; attempt < 10; attempt++) {
      statuses.push((await login({ ...CREDENTIALS, password: 'wrong' }, { from: '198.51.100.1' })).status)
    }

    expect(statuses).toEqual(Array.from({ length: 10 }, () => 401))

    // Верный пароль лимит не обходит
    const blocked = await login(CREDENTIALS, { from: '198.51.100.1' })

    expect(blocked.status).toBe(429)
    expect(apiErrorSchema.parse(await blocked.json()).code).toBe('too_many_requests')
    expect((await login(CREDENTIALS, { from: '198.51.100.2' })).status).toBe(200)
  })
})

describe('смена пароля во время входа', () => {
  const real = new PasswordHasher()
  let api: TestApp
  let duringVerify: () => Promise<void> = async () => {}

  beforeAll(async () => {
    api = await createTestApp({
      hasher: {
        hash: (password) => real.hash(password),
        // Старый хэш уже прочитан и проверен, но вход не закончен, пока не завершится `duringVerify`
        verify: async (passwordHash, password) => {
          const isValid = await real.verify(passwordHash, password)

          await duringVerify()

          return isValid
        },
      },
    })
  })

  afterAll(() => api?.close())

  it('сессия, открытая со старым паролем, не действует', async () => {
    const adminId = await api.createAdmin()
    const newPassword = 'change-me-again'
    let replaced = 0

    duringVerify = async () => {
      await new AdminUsersRepository(api.database.db).replacePassword(adminId, await real.hash(newPassword))
      replaced += 1
    }

    const cookie = await api.login()

    expect(replaced).toBe(1)
    expect(cookie).not.toBe('')

    for (const path of ['/api/auth/me', '/api/admin/showrooms']) {
      expect((await api.request(path, { cookie })).status, path).toBe(401)
    }

    duringVerify = async () => {}

    const fresh = await api.login({ ...CREDENTIALS, password: newPassword })

    expect((await api.request('/api/auth/me', { cookie: fresh })).status).toBe(200)
  })
})

describe('вход за HTTPS', () => {
  let api: TestApp

  beforeAll(async () => {
    api = await createTestApp({ cookieSecure: true })
    await api.createAdmin()
  })

  afterAll(() => api?.close())

  it('cookie помечена Secure и при входе, и при выходе', async () => {
    const headers = { 'X-Forwarded-Proto': 'https' }
    const login = await api.request('/api/auth/login', { method: 'POST', body: CREDENTIALS, headers })
    const logout = await api.request('/api/auth/logout', { method: 'POST', cookie: cookieOf(login), headers })

    for (const response of [login, logout]) {
      expect(response.headers.getSetCookie()[0].split('; ')).toContain('Secure')
    }
  })
})
