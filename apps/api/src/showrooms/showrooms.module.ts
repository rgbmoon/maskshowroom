import { Module } from '@nestjs/common'

import { DbModule } from '#src/db/db.module'
import { ModelsModule } from '#src/models/models.module'

import { AdminShowroomsController } from './admin-showrooms.controller'
import { ShowroomsController } from './showrooms.controller'
import { ShowroomsRepository } from './showrooms.repository'
import { ShowroomsService } from './showrooms.service'

/** Шоурумы: каталог для посетителя и управление для администратора. */
@Module({
  imports: [DbModule, ModelsModule],
  controllers: [ShowroomsController, AdminShowroomsController],
  providers: [ShowroomsService, ShowroomsRepository],
})
export class ShowroomsModule {}
