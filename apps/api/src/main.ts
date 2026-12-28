import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'

import { AppModule } from '#src/app.module'
import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'
import { configureApp } from '#src/utils'

const app = await NestFactory.create<NestExpressApplication>(AppModule)

configureApp(app)
app.enableShutdownHooks()
await app.listen(app.get<AppConfig>(APP_CONFIG).port)
