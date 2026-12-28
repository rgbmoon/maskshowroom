import { Inject, Injectable } from '@nestjs/common'
import { eq, sql } from 'drizzle-orm'

import { DATABASE } from '#src/db/constants'
import { adminUsers, session } from '#src/db/schema'
import type { Database } from '#src/db/types'

import type { AdminUser, AdminUserRow } from './types'

/** Администраторы. */
@Injectable()
export class AdminUsersRepository {
  private readonly db: Database

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db
  }

  async findByLogin(login: string): Promise<AdminUserRow | undefined> {
    const rows = await this.db
      .select({ id: adminUsers.id, login: adminUsers.login, passwordHash: adminUsers.passwordHash })
      .from(adminUsers)
      .where(eq(adminUsers.login, login))

    return rows.at(0)
  }

  async findById(id: string): Promise<AdminUser | undefined> {
    const rows = await this.db
      .select({ id: adminUsers.id, login: adminUsers.login })
      .from(adminUsers)
      .where(eq(adminUsers.id, id))

    return rows.at(0)
  }

  async create(admin: { login: string; passwordHash: string }): Promise<void> {
    await this.db.insert(adminUsers).values(admin)
  }

  /** Меняет пароль и завершает все сессии этого администратора. */
  async replacePassword(id: string, passwordHash: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(adminUsers).set({ passwordHash }).where(eq(adminUsers.id, id))
      await tx.delete(session).where(sql`${session.sess} ->> 'adminId' = ${id}`)
    })
  }
}
