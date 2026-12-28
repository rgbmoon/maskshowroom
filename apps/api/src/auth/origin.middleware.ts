import { Injectable } from '@nestjs/common'
import type { NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'

import { DomainError } from '#src/domain-error'

import { SAFE_METHODS } from './constants'
import { isSameOrigin } from './utils'

/** Отклоняет изменяющий запрос, если он пришёл не со страницы этого же сайта. */
@Injectable()
export class OriginMiddleware implements NestMiddleware<Request, Response> {
  use({ method, headers }: Request, _response: Response, next: NextFunction): void {
    if (!SAFE_METHODS.includes(method) && !isSameOrigin(headers.origin, headers.host)) {
      throw new DomainError('origin_forbidden', 'The request came from another site')
    }

    next()
  }
}
