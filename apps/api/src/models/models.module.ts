import { join } from 'node:path'

import { Module } from '@nestjs/common'

import { ConfigModule } from '#src/config/config.module'
import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'
import { DbModule } from '#src/db/db.module'
import { DiskStorage } from '#src/storage/disk-storage'

import { AdminModelsController } from './admin-models.controller'
import { CleanupService } from './cleanup.service'
import { CLOCK, IMAGE_FILES, IMAGES_DIRECTORY, MODEL_FILES, MODEL_LINKS, MODELS_DIRECTORY } from './constants'
import { FileQueue } from './file-queue'
import { ModelsController } from './models.controller'
import { ModelsRepository } from './models.repository'
import { ModelsService } from './models.service'
import { PreviewsController } from './previews.controller'
import { SignedModelLinks } from './signed-model-links'

const provideStorage = (token: symbol, directory: string) => ({
  provide: token,
  inject: [APP_CONFIG],
  useFactory: ({ storageDir }: AppConfig) => new DiskStorage(join(storageDir, directory)),
})

/** Модели масок. Соседним модулям отдаёт только выдачу ссылок. */
@Module({
  imports: [ConfigModule, DbModule],
  controllers: [AdminModelsController, ModelsController, PreviewsController],
  providers: [
    ModelsService,
    ModelsRepository,
    CleanupService,
    FileQueue,
    SignedModelLinks,
    { provide: MODEL_LINKS, useExisting: SignedModelLinks },
    { provide: CLOCK, useValue: Date.now },
    provideStorage(MODEL_FILES, MODELS_DIRECTORY),
    provideStorage(IMAGE_FILES, IMAGES_DIRECTORY),
  ],
  exports: [MODEL_LINKS],
})
export class ModelsModule {}
