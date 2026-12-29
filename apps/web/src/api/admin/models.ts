import { inject, injectable } from 'inversify'

import { parseAnswer } from '#src/api/utils'
import { TOKENS } from '#src/tokens'
import { MODEL_CONTENT_TYPE } from '@maskshowroom/contracts/constants'
import { uploadedModelSchema } from '@maskshowroom/contracts/models'
import type { UploadedModel } from '@maskshowroom/contracts/models'

import type { FileSender, UploadOptions } from './types'

/** Загрузка моделей на сервер. */
@injectable()
export class AdminModelsApi {
  private readonly sender: FileSender

  constructor(@inject(TOKENS.fileSender) sender: FileSender) {
    this.sender = sender
  }

  /** Отправляет файл и ждёт, пока сервер его обработает. */
  async upload(file: Blob, options: UploadOptions): Promise<UploadedModel> {
    const answer = await this.sender.send('/api/admin/models', file, { ...options, contentType: MODEL_CONTENT_TYPE })
    return parseAnswer(answer, uploadedModelSchema)
  }
}
