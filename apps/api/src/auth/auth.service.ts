import { randomUUID } from 'node:crypto'

import { Inject, Injectable } from '@nestjs/common'
import type { OnModuleInit } from '@nestjs/common'

import { DomainError } from '#src/domain-error'
import type { LoginRequest, SessionUser } from '@maskshowroom/contracts/auth'

import { AdminUsersRepository } from './admin-users.repository'
import { PasswordHasher } from './password-hasher'
import type { AdminUser } from './types'
import { normalizeLogin } from './utils'

/** Проверка пароля и администратора сессии. */
@Injectable()
export class AuthService implements OnModuleInit {
  private readonly repository: AdminUsersRepository
  private readonly hasher: PasswordHasher
  private unknownLoginHash = ''

  constructor(
    @Inject(AdminUsersRepository) repository: AdminUsersRepository,
    @Inject(PasswordHasher) hasher: PasswordHasher
  ) {
    this.repository = repository
    this.hasher = hasher
  }

  /** Готовит хэш для неизвестных логинов с теми же настройками, что у настоящих. */
  async onModuleInit(): Promise<void> {
    this.unknownLoginHash = await this.hasher.hash(randomUUID())
  }

  /** Находит администратора по логину и паролю. Неизвестный логин и неверный пароль неотличимы. */
  async authenticate({ login, password }: LoginRequest): Promise<AdminUser> {
    const admin = await this.repository.findByLogin(normalizeLogin(login))
    // Пароль проверяется и без администратора: иначе быстрый отказ выдавал бы, что логина нет
    const isValid = await this.hasher.verify(admin?.passwordHash ?? this.unknownLoginHash, password)

    if (!admin || !isValid) throw new DomainError('invalid_credentials', 'Wrong login or password')

    return { id: admin.id, login: admin.login }
  }

  /** Администратор сессии. Удалённому доступ закрыт сразу, а не по истечении сессии. */
  async getSessionUser(adminId: string | undefined): Promise<SessionUser> {
    const admin = adminId === undefined ? undefined : await this.repository.findById(adminId)

    if (!admin) throw new DomainError('unauthorized', 'Sign in first')

    return { login: admin.login }
  }
}
