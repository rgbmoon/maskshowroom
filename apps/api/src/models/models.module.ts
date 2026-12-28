import { Module } from '@nestjs/common'

import { MODEL_LINKS } from './constants'
import { StubModelLinks } from './stub-model-links'

/** Модели масок. Соседним модулям отдаёт только выдачу ссылок. */
@Module({
  providers: [{ provide: MODEL_LINKS, useClass: StubModelLinks }],
  exports: [MODEL_LINKS],
})
export class ModelsModule {}
