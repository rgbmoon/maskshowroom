import { Module } from '@nestjs/common'

import { ConfigModule } from '#src/config/config.module'
import { HealthModule } from '#src/health/health.module'

/** Корневой модуль API. */
@Module({ imports: [ConfigModule, HealthModule] })
export class AppModule {}
