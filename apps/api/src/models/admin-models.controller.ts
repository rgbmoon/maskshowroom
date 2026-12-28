import { Controller, Inject, Param, Post, Put, Req } from '@nestjs/common'
import type { Request } from 'express'

import { ZodPipe } from '#src/zod.pipe'
import { CUTOUT_MAX_BYTES, MODEL_MAX_BYTES, PREVIEW_MAX_BYTES } from '@maskshowroom/contracts/constants'
import { idParamsSchema } from '@maskshowroom/contracts/ids'
import type { IdParams } from '@maskshowroom/contracts/ids'
import type { UploadedCutout, UploadedModel, UploadedPreview } from '@maskshowroom/contracts/models'

import { ModelsService } from './models.service'
import { readBody } from './utils'

/** Загрузка моделей и их картинок: тело запроса и есть файл. Доступ закрывает `AuthModule` по префиксу `/api/admin`. */
@Controller('admin/models')
export class AdminModelsController {
  private readonly service: ModelsService

  constructor(@Inject(ModelsService) service: ModelsService) {
    this.service = service
  }

  @Post()
  upload(@Req() request: Request): Promise<UploadedModel> {
    return this.service.upload(() => readBody(request, MODEL_MAX_BYTES))
  }

  @Put(':id/preview')
  async setPreview(
    @Param(new ZodPipe(idParamsSchema)) { id }: IdParams,
    @Req() request: Request
  ): Promise<UploadedPreview> {
    return { previewUrl: await this.service.setImage(id, 'preview', await readBody(request, PREVIEW_MAX_BYTES)) }
  }

  @Put(':id/cutout')
  async setCutout(
    @Param(new ZodPipe(idParamsSchema)) { id }: IdParams,
    @Req() request: Request
  ): Promise<UploadedCutout> {
    return { cutoutUrl: await this.service.setImage(id, 'cutout', await readBody(request, CUTOUT_MAX_BYTES)) }
  }
}
