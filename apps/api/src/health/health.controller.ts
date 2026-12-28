import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common'
import type { Response } from 'express'

import type { Health } from '@maskshowroom/contracts/health'

import { HealthService } from './health.service'

/** `GET /api/health`: 200, когда база отвечает, иначе 503. */
@Controller('health')
export class HealthController {
  private readonly service: HealthService

  constructor(@Inject(HealthService) service: HealthService) {
    this.service = service
  }

  @Get()
  async check(@Res({ passthrough: true }) response: Response): Promise<Health> {
    const health = await this.service.check()

    response.status(health.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)

    return health
  }
}
