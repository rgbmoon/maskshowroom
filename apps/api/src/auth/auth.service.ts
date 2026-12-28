import { randomUUID } from 'node:crypto'

import { Inject, Injectable } from '@nestjs/common'
import type { OnModuleInit } from '@nestjs/common'

import { DomainError } from '#src/domain-error'
import type { LoginRequest, SessionUser } from '@maskshowroom/contracts/auth'

import { AdminUsersRepository } from './admin-users.repository'
import { PasswordHasher } from './password-hasher'
import type { AuthenticatedAdmin, SessionIdentity } from './types'
import { fingerprintOf, normalizeLogin } from './utils'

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
  async authenticate({ login, password }: LoginRequest): Promise<AuthenticatedAdmin> {
    const admin = await this.repository.findByLogin(normalizeLogin(login))
    // Пароль проверяется и без администратора: иначе быстрый отказ выдавал бы, что логина нет
    const isValid = await this.hasher.verify(admin?.passwordHash ?? this.unknownLoginHash, password)

    if (!admin || !isValid) throw new DomainError('invalid_credentials', 'Wrong login or password')

    return {
      user: { login: admin.login },
      // Отпечаток того хэша, который проверен: если пароль сменят до конца входа, сессия окажется недействительной
      identity: { adminId: admin.id, passwordFingerprint: fingerprintOf(admin.passwordHash) },
    }
  }

  /** Администратор сессии. Удаление администратора и смена пароля закрывают доступ сразу, а не по истечении сессии. */
  async getSessionUser({ adminId, passwordFingerprint }: Partial<SessionIdentity>): Promise<SessionUser> {
    const admin = adminId === undefined ? undefined : await this.repository.findById(adminId)

    if (!admin || fingerprintOf(admin.passwordHash) !== passwordFingerprint) {
      throw new DomainError('unauthorized', 'Sign in first')
    }

    return { login: admin.login }
  }
}
