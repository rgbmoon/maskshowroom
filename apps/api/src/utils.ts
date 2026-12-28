import type { NestExpressApplication } from '@nestjs/platform-express'

import { ApiErrorFilter } from './api-error.filter'

/** Общая настройка HTTP: одна и та же в `main.ts` и в тестах. */
export const configureApp = (app: NestExpressApplication): void => {
  app.setGlobalPrefix('api')
  app.disable('x-powered-by')
  app.useGlobalFilters(new ApiErrorFilter())
}
