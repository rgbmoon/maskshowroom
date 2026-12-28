import { Inject, Injectable, Logger } from '@nestjs/common'

import type { Health } from '@maskshowroom/contracts/health'

import { HealthRepository } from './health.repository'

/** Состояние API: он работоспособен, пока отвечает база. */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name)
  private readonly repository: HealthRepository

  constructor(@Inject(HealthRepository) repository: HealthRepository) {
    this.repository = repository
  }

  /** Проверяет базу. Её ошибку пишет в лог, а не бросает. */
  async check(): Promise<Health> {
    try {
      await this.repository.ping()

      return { status: 'ok' }
    } catch (error) {
      this.logger.warn(`Database is unavailable: ${error instanceof Error ? error.message : 'unknown error'}`)

      return { status: 'unavailable' }
    }
  }
}
