import type { NestExpressApplication } from '@nestjs/platform-express'

/** Общая настройка HTTP: одна и та же в `main.ts` и в тестах. */
export const configureApp = (app: NestExpressApplication): void => {
  app.setGlobalPrefix('api')
  app.disable('x-powered-by')
}
