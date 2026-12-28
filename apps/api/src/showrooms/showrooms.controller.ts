import { Controller, Get, Header, Inject, Param, UseGuards } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'

import { ZodPipe } from '#src/zod.pipe'
import { idParamsSchema } from '@maskshowroom/contracts/ids'
import type { IdParams } from '@maskshowroom/contracts/ids'
import type { Showroom, ShowroomList } from '@maskshowroom/contracts/showrooms'

import { ShowroomsService } from './showrooms.service'

/** Каталог для посетителя. Число запросов ограничивает общий лимит из `AppModule`, у каждого метода свой счётчик. */
@Controller('showrooms')
@UseGuards(ThrottlerGuard)
export class ShowroomsController {
  private readonly service: ShowroomsService

  constructor(@Inject(ShowroomsService) service: ShowroomsService) {
    this.service = service
  }

  @Get()
  @Header('Cache-Control', 'no-cache')
  list(): Promise<ShowroomList> {
    return this.service.list()
  }

  /** Ответ несёт временную ссылку на модель, поэтому нигде не хранится. */
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  get(@Param(new ZodPipe(idParamsSchema)) { id }: IdParams): Promise<Showroom> {
    return this.service.get(id)
  }
}
