import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post, Put, Req } from '@nestjs/common'
import type { Request } from 'express'

import { ZodPipe } from '#src/zod.pipe'
import { CUTOUT_MAX_BYTES, MODEL_MAX_BYTES, PREVIEW_MAX_BYTES } from '@maskshowroom/contracts/constants'
import { idParamsSchema } from '@maskshowroom/contracts/ids'
import type { IdParams } from '@maskshowroom/contracts/ids'
import { importModelRequestSchema, maskFileParamsSchema } from '@maskshowroom/contracts/models'
import type {
  ImportedModel,
  ImportModelRequest,
  MaskFileParams,
  UploadedCutout,
  UploadedModel,
  UploadedPreview,
} from '@maskshowroom/contracts/models'

import { FILE_MAX_BYTES } from './constants'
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

  /** Приём готовой маски с другого сайта: сначала запись, потом файлы, которых не хватило, и снова запись. */
  @Put('import')
  importModel(@Body(new ZodPipe(importModelRequestSchema)) request: ImportModelRequest): Promise<ImportedModel> {
    return this.service.importModel(request)
  }

  @Put('files/:kind/:sha256')
  @HttpCode(HttpStatus.NO_CONTENT)
  importFile(@Param(new ZodPipe(maskFileParamsSchema)) params: MaskFileParams, @Req() request: Request): Promise<void> {
    return this.service.importFile(params, () => readBody(request, FILE_MAX_BYTES[params.kind]))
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
