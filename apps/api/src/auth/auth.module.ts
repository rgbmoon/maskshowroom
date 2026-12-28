import { Module } from '@nestjs/common'
import type { MiddlewareConsumer, NestModule } from '@nestjs/common'

import { ConfigModule } from '#src/config/config.module'
import { DbModule } from '#src/db/db.module'

import { AdminUsersRepository } from './admin-users.repository'
import { AdminMiddleware } from './admin.middleware'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { OriginMiddleware } from './origin.middleware'
import { PasswordHasher } from './password-hasher'
import { SessionMiddleware } from './session.middleware'
import { SessionRepository } from './session.repository'
import { noStore } from './utils'

/** Вход и защита всего API: `Origin` у изменяющих запросов и доступ к `/api/admin`. */
@Module({
  imports: [ConfigModule, DbModule],
  controllers: [AuthController],
  providers: [AuthService, AdminUsersRepository, SessionRepository, PasswordHasher],
})
export class AuthModule implements NestModule {
  /** Префикс закрывают middleware, а не guard: guard не видит путей, для которых нет маршрута. Порядок важен. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(noStore).forRoutes('auth', 'admin')
    consumer.apply(OriginMiddleware).forRoutes('{*path}')
    consumer.apply(SessionMiddleware).forRoutes('auth', 'admin')
    consumer.apply(AdminMiddleware).forRoutes('admin')
  }
}
