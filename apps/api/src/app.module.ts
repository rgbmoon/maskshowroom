import { Module } from '@nestjs/common'
import { ThrottlerModule } from '@nestjs/throttler'

import { AuthModule } from '#src/auth/auth.module'
import { ConfigModule } from '#src/config/config.module'
import { HealthModule } from '#src/health/health.module'
import { ShowroomsModule } from '#src/showrooms/showrooms.module'

/** Корневой модуль API. */
@Module({
  imports: [
    ConfigModule,
    // Лимит с адреса на каждый маршрут под ThrottlerGuard: 60 запросов в минуту. Счётчики в памяти, вход задаёт свой лимит
    ThrottlerModule.forRoot([{ limit: 60, ttl: 60 * 1000 }]),
    AuthModule,
    HealthModule,
    ShowroomsModule,
  ],
})
export class AppModule {}
