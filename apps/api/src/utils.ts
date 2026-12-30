import type { NestExpressApplication } from '@nestjs/platform-express'

import { ApiErrorFilter } from './api-error.filter'

/** Общая настройка HTTP: одна и та же в `main.ts` и в тестах. */
export const configureApp = (app: NestExpressApplication): void => {
  app.setGlobalPrefix('api')
  app.disable('x-powered-by')
  // Перед API стоит прокси из частной сети. Без этого все посетители делили бы один лимит, а адресу извне верить нельзя
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal'])
  app.useGlobalFilters(new ApiErrorFilter())
}

/** Публичный адрес миниатюры или вырезки. */
export const toImageUrl = (sha256: string): string => `/api/previews/${sha256}`

/**
 * Ошибка команды одной строкой. Ошибка Drizzle печатает параметры запроса, а среди них бывает хэш пароля, поэтому
 * показываем только её причину.
 */
export const describeError = (error: unknown): string => {
  if (!(error instanceof Error)) return 'unknown error'
  if (error.name === 'AbortError') return 'interrupted'

  // Когда не ответил ни один адрес сайта, у причины бывает пустой текст
  return (error.cause instanceof Error && error.cause.message) || error.message
}
