import { Controller, Get, Inject, Param, Query, Res, UseGuards } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import type { Response } from 'express'

import { DomainError } from '#src/domain-error'
import { ZodPipe } from '#src/zod.pipe'
import { MODEL_CONTENT_TYPE } from '@maskshowroom/contracts/constants'
import { fileParamsSchema, modelLinkQuerySchema } from '@maskshowroom/contracts/models'
import type { FileParams } from '@maskshowroom/contracts/models'

import { ModelsService } from './models.service'
import { sendFile } from './utils'

/** Файлы моделей по временным ссылкам. */
@Controller('models')
@UseGuards(ThrottlerGuard)
export class ModelsController {
  private readonly service: ModelsService

  constructor(@Inject(ModelsService) service: ModelsService) {
    this.service = service
  }

  @Get(':sha256')
  async get(
    @Param(new ZodPipe(fileParamsSchema)) { sha256 }: FileParams,
    @Query() query: unknown,
    @Res() response: Response
  ): Promise<void> {
    const link = modelLinkQuerySchema.safeParse(query)

    // Ссылка без подписи или с подписью не той формы — тоже поддельная
    if (!link.success) throw new DomainError('link_invalid', 'The link is not valid')

    const { secondsLeft, ...file } = await this.service.openModel(sha256, link.data)

    await sendFile(response, file, {
      'Content-Type': MODEL_CONTENT_TYPE,
      'Cache-Control': `private, max-age=${secondsLeft}`,
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
  }
}
