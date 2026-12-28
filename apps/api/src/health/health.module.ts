import { Module } from '@nestjs/common'

import { DbModule } from '#src/db/db.module'

import { HealthController } from './health.controller'
import { HealthRepository } from './health.repository'
import { HealthService } from './health.service'

/** Проверка работоспособности для Compose и мониторинга. */
@Module({
  imports: [DbModule],
  controllers: [HealthController],
  providers: [HealthService, HealthRepository],
})
export class HealthModule {}
