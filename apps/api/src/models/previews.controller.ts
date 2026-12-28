import { Controller, Get, Inject, Param, Res, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { Response } from 'express'

import { ZodPipe } from '#src/zod.pipe'
import { fileParamsSchema } from '@maskshowroom/contracts/models'
import type { FileParams } from '@maskshowroom/contracts/models'

import { IMAGE_CACHE_CONTROL, IMAGE_LIMIT } from './constants'
import { ModelsService } from './models.service'
import { sendFile } from './utils'

/** Миниатюры и вырезки для каталога. */
@Controller('previews')
@UseGuards(ThrottlerGuard)
export class PreviewsController {
  private readonly service: ModelsService

  constructor(@Inject(ModelsService) service: ModelsService) {
    this.service = service
  }

  @Get(':sha256')
  @Throttle({ default: IMAGE_LIMIT })
  async get(@Param(new ZodPipe(fileParamsSchema)) { sha256 }: FileParams, @Res() response: Response): Promise<void> {
    const { contentType, ...file } = await this.service.openImage(sha256)

    // Заголовок кэша — только у найденной картинки: отказ на год запоминать нельзя
    await sendFile(response, file, { 'Content-Type': contentType, 'Cache-Control': IMAGE_CACHE_CONTROL })
  }
}
