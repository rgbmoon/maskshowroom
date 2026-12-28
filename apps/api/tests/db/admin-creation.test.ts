import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { AdminCreator } from '#src/auth/admin-creator'
import { AdminUsersRepository } from '#src/auth/admin-users.repository'
import { PasswordHasher } from '#src/auth/password-hasher'
import { adminUsers, session } from '#src/db/schema'

import { CREDENTIALS, createTestApp } from './test-app'
import type { TestApp } from './test-app'

const NEW_PASSWORD = 'change-me-again'

describe('создание администратора', () => {
  let api: TestApp

  /** Команда с заранее известными ответами. Лишний вопрос роняет тест. */
  const run = (login: string, { replace, passwords }: { replace?: boolean; passwords: string[] }) => {
    const answers = [...passwords]

    return new AdminCreator(new AdminUsersRepository(api.database.db), new PasswordHasher(), {
      confirm: async () => {
        if (replace === undefined) throw new Error('Unexpected confirmation')

        return replace
      },
      readPassword: async () => {
        const answer = answers.shift()

        if (answer === undefined) throw new Error('Unexpected password question')

        return answer
      },
    }).run(login)
  }

  const canUse = async (cookie: string) => (await api.request('/api/auth/me', { cookie })).status === 200

  beforeAll(async () => {
    api = await createTestApp()
  })

  beforeEach(async () => {
    await api.database.db.delete(session)
    await api.database.db.delete(adminUsers)
  })

  afterAll(() => api?.close())

  it('создаёт администратора, который может войти; пароль хранится хэшем argon2id', async () => {
    expect(await run('Admin', { passwords: [CREDENTIALS.password, CREDENTIALS.password] })).toBe('created')

    const [{ login, passwordHash }] = await api.database.db.select().from(adminUsers)

    expect(login).toBe('admin')
    expect(passwordHash).toMatch(/^\$argon2id\$/)
    expect(await canUse(await api.login())).toBe(true)
  })

  it('занятый логин: замена пароля завершает сессии только этого администратора', async () => {
    const other = { login: 'other', password: CREDENTIALS.password }

    await api.createAdmin()
    await api.createAdmin(other)

    const [cookie, otherCookie] = [await api.login(), await api.login(other)]

    expect(await run('ADMIN', { replace: true, passwords: [NEW_PASSWORD, NEW_PASSWORD] })).toBe('replaced')
    expect(await canUse(cookie)).toBe(false)
    expect(await canUse(otherCookie)).toBe(true)
    await expect(api.login()).rejects.toThrow('401')
    expect(await canUse(await api.login({ login: 'admin', password: NEW_PASSWORD }))).toBe(true)
  })

  it('отказ от замены ничего не меняет', async () => {
    await api.createAdmin()

    const cookie = await api.login()

    expect(await run('admin', { replace: false, passwords: [] })).toBe('cancelled')
    expect(await canUse(cookie)).toBe(true)
  })

  it.each([
    ['короткий пароль', 'admin', ['short'], 'at least 12'],
    ['пароль, который не примет вход', 'admin', ['a'.repeat(257)], 'too long'],
    ['пароли различаются', 'admin', [CREDENTIALS.password, NEW_PASSWORD], 'do not match'],
    ['пустой логин', '  ', [], '1 to 64'],
  ])('отклоняет: %s', async (_name, login, passwords, message) => {
    await expect(run(login, { passwords })).rejects.toThrow(message)
    expect(await api.database.db.$count(adminUsers)).toBe(0)
  })
})
