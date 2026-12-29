import { inject, injectable } from 'inversify'

import type { RawAnswer } from '#src/api/types'
import { parseAnswer } from '#src/api/utils'
import { TOKENS } from '#src/tokens'
import { CUTOUT_CONTENT_TYPE, MODEL_CONTENT_TYPE, PREVIEW_CONTENT_TYPE } from '@maskshowroom/contracts/constants'
import { uploadedCutoutSchema, uploadedModelSchema, uploadedPreviewSchema } from '@maskshowroom/contracts/models'
import type { UploadedCutout, UploadedModel, UploadedPreview } from '@maskshowroom/contracts/models'

import type { FileSender, UploadOptions } from './types'

const PATH = '/api/admin/models'

/** Загрузка моделей и их картинок на сервер. */
@injectable()
export class AdminModelsApi {
  private readonly sender: FileSender

  constructor(@inject(TOKENS.fileSender) sender: FileSender) {
    this.sender = sender
  }

  /** Отправляет файл и ждёт, пока сервер его обработает. */
  async upload(file: Blob, options: UploadOptions): Promise<UploadedModel> {
    const answer = await this.sender.send(PATH, file, { ...options, contentType: MODEL_CONTENT_TYPE })
    return parseAnswer(answer, uploadedModelSchema)
  }

  /** Заменяет миниатюру модели. */
  async setPreview(id: string, file: Blob, signal: AbortSignal): Promise<UploadedPreview> {
    return parseAnswer(await this.put(id, 'preview', file, PREVIEW_CONTENT_TYPE, signal), uploadedPreviewSchema)
  }

  /** Заменяет вырезку модели. */
  async setCutout(id: string, file: Blob, signal: AbortSignal): Promise<UploadedCutout> {
    return parseAnswer(await this.put(id, 'cutout', file, CUTOUT_CONTENT_TYPE, signal), uploadedCutoutSchema)
  }

  private put(id: string, kind: string, file: Blob, contentType: string, signal: AbortSignal): Promise<RawAnswer> {
    return this.sender.send(`${PATH}/${encodeURIComponent(id)}/${kind}`, file, { method: 'PUT', contentType, signal })
  }
}
