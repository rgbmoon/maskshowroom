import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common'
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common'
import type { Response } from 'express'

import type { ApiError } from '@maskshowroom/contracts/errors'

import { ERROR_BY_STATUS, STATUS_BY_CODE } from './constants'
import { DomainError } from './domain-error'

/** Приводит любую ошибку к `ApiError` из контрактов. Текст непредвиденной ошибки остаётся в логе. */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiErrorFilter.name)

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>()
    const { status, body } = this.describe(error)

    if (status >= 500) {
      // Обёртка Drizzle печатает параметры запроса, а в логах их быть не должно: пишем только её причину
      const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error

      this.logger.error(reason instanceof Error ? (reason.stack ?? reason.message) : 'Unknown error')
    }

    // Файл уже отдаётся: код ответа не поменять, обрыв покажет клиенту, что он неполный
    if (response.headersSent) response.destroy()
    else response.status(status).json(body)
  }

  private describe(error: unknown): { status: number; body: ApiError } {
    if (error instanceof DomainError) {
      const { code, message, fields } = error

      return { status: STATUS_BY_CODE[code], body: { code, message, fields } }
    }

    const status = this.statusOf(error)

    if (status >= 500) {
      return { status, body: { code: 'internal', message: 'Something went wrong' } }
    }

    return { status, body: ERROR_BY_STATUS[status] ?? { code: 'validation_failed', message: 'Invalid request' } }
  }

  private statusOf(error: unknown): number {
    if (error instanceof HttpException) return error.getStatus()

    // Разбор JSON и предел тела проверяет сам Express: его ошибки несут код ответа в поле `status`
    const status: unknown = error instanceof Error && 'status' in error ? error.status : undefined
    const isClientError = typeof status === 'number' && status >= 400 && status < 500

    return isClientError ? status : HttpStatus.INTERNAL_SERVER_ERROR
  }
}
