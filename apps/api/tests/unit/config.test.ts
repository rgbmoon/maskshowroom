import { describe, expect, it } from 'vitest'

import { parseConfig } from '#src/config/utils'

const DATABASE_URL = 'postgres://user:change-me@db:5432/app'

const messageOf = (env: Record<string, string | undefined>): string => {
  try {
    parseConfig(env)
  } catch (error) {
    return String(error)
  }

  throw new Error('parseConfig accepted an invalid environment')
}

describe('parseConfig', () => {
  it('подставляет порт по умолчанию', () => {
    expect(parseConfig({ DATABASE_URL })).toEqual({ databaseUrl: DATABASE_URL, port: 3000 })
  })

  it('читает порт числом', () => {
    expect(parseConfig({ DATABASE_URL, PORT: '4000' }).port).toBe(4000)
  })

  it('называет все неверные переменные сразу', () => {
    const message = messageOf({ PORT: '' })

    expect(message).toContain('DATABASE_URL')
    expect(message).toContain('PORT')
  })

  it('не печатает значения', () => {
    const message = messageOf({ DATABASE_URL: 'mysql://user:change-me@db/app', PORT: 'wrong-port' })

    expect(message).not.toContain('change-me')
    expect(message).not.toContain('wrong-port')
  })
})
