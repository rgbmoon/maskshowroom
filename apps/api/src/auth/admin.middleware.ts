import { Inject, Injectable } from '@nestjs/common'
import type { NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'

import { AuthService } from './auth.service'

/** Пропускает только администратора. Стоит на всём префиксе `/api/admin`, раньше любых маршрутов. */
@Injectable()
export class AdminMiddleware implements NestMiddleware<Request, Response> {
  private readonly service: AuthService

  constructor(@Inject(AuthService) service: AuthService) {
    this.service = service
  }

  async use(request: Request, _response: Response, next: NextFunction): Promise<void> {
    await this.service.getSessionUser(request.session.adminId)
    next()
  }
}
