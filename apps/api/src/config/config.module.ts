import { Module } from '@nestjs/common'

import { APP_CONFIG } from './constants'
import { loadConfig } from './utils'

/** Разбирает окружение один раз при старте и отдаёт его под токеном `APP_CONFIG`. */
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: loadConfig }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
