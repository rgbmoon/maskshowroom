import { DomainError } from '#src/domain-error'
import { loginRequestSchema } from '@maskshowroom/contracts/auth'

import type { AdminUsersRepository } from './admin-users.repository'
import { PASSWORD_MIN_LENGTH } from './constants'
import type { PasswordHasher } from './password-hasher'
import type { AdminCreationResult, AdminPrompt } from './types'
import { normalizeLogin } from './utils'

/** Создаёт администратора или меняет ему пароль. Вопросы задаёт через `AdminPrompt` и о терминале не знает. */
export class AdminCreator {
  private readonly repository: AdminUsersRepository
  private readonly hasher: PasswordHasher
  private readonly prompt: AdminPrompt

  constructor(repository: AdminUsersRepository, hasher: PasswordHasher, prompt: AdminPrompt) {
    this.repository = repository
    this.hasher = hasher
    this.prompt = prompt
  }

  async run(rawLogin: string): Promise<AdminCreationResult> {
    const login = this.parseLogin(rawLogin)
    const existing = await this.repository.findByLogin(login)

    if (existing && !(await this.prompt.confirm(`Admin "${login}" already exists. Replace the password?`))) {
      return 'cancelled'
    }

    const passwordHash = await this.hasher.hash(await this.askPassword())

    if (!existing) {
      await this.repository.create({ login, passwordHash })

      return 'created'
    }

    await this.repository.replacePassword(existing.id, passwordHash)

    return 'replaced'
  }

  private parseLogin(rawLogin: string): string {
    // Правила те же, что у входа: иначе можно создать логин, под которым не войти
    const result = loginRequestSchema.shape.login.safeParse(rawLogin)

    if (!result.success) throw new DomainError('validation_failed', 'The login must be 1 to 64 characters long')

    return normalizeLogin(result.data)
  }

  private async askPassword(): Promise<string> {
    const password = await this.prompt.readPassword('Password: ')

    if (password.length < PASSWORD_MIN_LENGTH) {
      throw new DomainError('validation_failed', `The password must be at least ${PASSWORD_MIN_LENGTH} characters long`)
    }

    if (!loginRequestSchema.shape.password.safeParse(password).success) {
      throw new DomainError('validation_failed', 'The password is too long')
    }

    if ((await this.prompt.readPassword('Repeat the password: ')) !== password) {
      throw new DomainError('validation_failed', 'The passwords do not match')
    }

    return password
  }
}
