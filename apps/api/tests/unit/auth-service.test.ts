import { describe, expect, it } from 'vitest'

import type { AdminUsersRepository } from '#src/auth/admin-users.repository'
import { AuthService } from '#src/auth/auth.service'

const ADMIN = { id: '33333333-3333-4333-8333-333333333333', login: 'admin', passwordHash: 'hash of admin' }

// Время ответа тестом не измерить, поэтому проверяется его причина: argon2 считается в обоих случаях
describe('проверка пароля', () => {
  it('неизвестный логин стоит столько же, сколько неверный пароль', async () => {
    const verified: string[] = []
    const repository = { findByLogin: async (login: string) => (login === ADMIN.login ? ADMIN : undefined) }
    const hasher = {
      hash: async () => 'prepared hash',
      verify: async (hash: string) => {
        verified.push(hash)

        return false
      },
    }
    const service = new AuthService(repository as unknown as AdminUsersRepository, hasher)

    await service.onModuleInit()

    for (const login of ['nobody', 'admin']) {
      await expect(service.authenticate({ login, password: 'change-me' })).rejects.toMatchObject({
        code: 'invalid_credentials',
      })
    }

    expect(verified).toEqual(['prepared hash', 'hash of admin'])
  })
})
