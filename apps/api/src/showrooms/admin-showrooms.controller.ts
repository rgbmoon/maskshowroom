import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, Patch, Post, Put } from '@nestjs/common'

import { ZodPipe } from '#src/zod.pipe'
import { idParamsSchema } from '@maskshowroom/contracts/ids'
import type { IdParams } from '@maskshowroom/contracts/ids'
import {
  createShowroomRequestSchema,
  putShowroomRequestSchema,
  updateShowroomRequestSchema,
} from '@maskshowroom/contracts/showrooms'
import type {
  AdminShowroom,
  AdminShowroomList,
  CreateShowroomRequest,
  PutShowroomRequest,
  UpdateShowroomRequest,
} from '@maskshowroom/contracts/showrooms'

import { ShowroomsService } from './showrooms.service'

/** Управление шоурумами. Доступ закрывает `AuthModule` по префиксу `/api/admin`. */
@Controller('admin/showrooms')
export class AdminShowroomsController {
  private readonly service: ShowroomsService

  constructor(@Inject(ShowroomsService) service: ShowroomsService) {
    this.service = service
  }

  @Get()
  list(): Promise<AdminShowroomList> {
    return this.service.listForAdmin()
  }

  @Post()
  create(@Body(new ZodPipe(createShowroomRequestSchema)) request: CreateShowroomRequest): Promise<AdminShowroom> {
    return this.service.create(request)
  }

  @Get(':id')
  get(@Param(new ZodPipe(idParamsSchema)) { id }: IdParams): Promise<AdminShowroom> {
    return this.service.getForAdmin(id)
  }

  /** Запись другого сайта: создаётся или заменяется целиком. */
  @Put(':id')
  put(
    @Param(new ZodPipe(idParamsSchema)) { id }: IdParams,
    @Body(new ZodPipe(putShowroomRequestSchema)) request: PutShowroomRequest
  ): Promise<AdminShowroom> {
    return this.service.put(id, request)
  }

  @Patch(':id')
  update(
    @Param(new ZodPipe(idParamsSchema)) { id }: IdParams,
    @Body(new ZodPipe(updateShowroomRequestSchema)) changes: UpdateShowroomRequest
  ): Promise<AdminShowroom> {
    return this.service.update(id, changes)
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@Param(new ZodPipe(idParamsSchema)) { id }: IdParams): Promise<void> {
    return this.service.delete(id)
  }
}
