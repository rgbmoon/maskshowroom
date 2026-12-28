import { describe, expect, it } from 'vitest'

import { parseConfig } from '#src/config/utils'

const DATABASE_URL = 'postgres://user:change-me@db:5432/app'
const SESSION_SECRET = 'change-me-'.repeat(4)
const STORAGE_DIR = '/data'
/** Окружение без необязательных переменных. */
const ENV = { DATABASE_URL, SESSION_SECRET, STORAGE_DIR }

const messageOf = (env: Record<string, string | undefined>): string => {
  try {
    parseConfig(env)
  } catch (error) {
    return String(error)
  }

  throw new Error('parseConfig accepted an invalid environment')
}

describe('parseConfig', () => {
  it('без необязательных переменных берёт безопасные значения', () => {
    expect(parseConfig(ENV)).toEqual({
      databaseUrl: DATABASE_URL,
      port: 3000,
      sessionSecret: SESSION_SECRET,
      cookieSecure: true,
      storageDir: STORAGE_DIR,
    })
  })

  it('читает порт числом', () => {
    expect(parseConfig({ ...ENV, PORT: '4000' }).port).toBe(4000)
  })

  it('называет все неверные переменные сразу', () => {
    const message = messageOf({ PORT: '' })

    expect(message).toContain('DATABASE_URL')
    expect(message).toContain('PORT')
  })

  it.each(['', 'short'])('отклоняет слабый секрет сессии: %j', (secret) => {
    expect(messageOf({ ...ENV, SESSION_SECRET: secret })).toContain('SESSION_SECRET')
  })

  it('не принимает опечатку за выключенный Secure', () => {
    expect(messageOf({ ...ENV, COOKIE_SECURE: 'no' })).toContain('COOKIE_SECURE')
  })

  it.each([undefined, '', 'data'])('каталог файлов — только полный путь: %j', (dir) => {
    expect(messageOf({ ...ENV, STORAGE_DIR: dir })).toContain('STORAGE_DIR')
  })

  it('не печатает значения', () => {
    const message = messageOf({ DATABASE_URL: 'mysql://user:change-me@db/app', PORT: 'wrong-port' })

    expect(message).not.toContain('change-me')
    expect(message).not.toContain('wrong-port')
  })
})
