import { Inject, Injectable } from '@nestjs/common'

import { DomainError } from '#src/domain-error'
import type { ModelStorage, StoredFile } from '#src/storage/types'
import { toImageUrl } from '#src/utils'
import type { ModelLinkQuery, UploadedModel } from '@maskshowroom/contracts/models'

import { IMAGE_FILES, IMAGE_FORMATS, MODEL_FILES } from './constants'
import { encodeImage } from './encode-image'
import { FileQueue } from './file-queue'
import { ModelsRepository } from './models.repository'
import { processModel } from './processing/process-model'
import { SignedModelLinks } from './signed-model-links'
import type { ImageKind } from './types'

/** Загрузка моделей и картинок, выдача файлов. */
@Injectable()
export class ModelsService {
  private readonly repository: ModelsRepository
  private readonly modelFiles: ModelStorage
  private readonly imageFiles: ModelStorage
  private readonly links: SignedModelLinks
  private readonly queue: FileQueue
  private isUploading = false

  constructor(
    @Inject(ModelsRepository) repository: ModelsRepository,
    @Inject(MODEL_FILES) modelFiles: ModelStorage,
    @Inject(IMAGE_FILES) imageFiles: ModelStorage,
    @Inject(SignedModelLinks) links: SignedModelLinks,
    @Inject(FileQueue) queue: FileQueue
  ) {
    this.repository = repository
    this.modelFiles = modelFiles
    this.imageFiles = imageFiles
    this.links = links
    this.queue = queue
  }

  /**
   * Обрабатывает и сохраняет модель. Обработка занимает сотни мегабайт, поэтому идёт по одной, и место занимается ещё
   * до чтения файла. Повторная загрузка возвращает прежнюю запись и дополняет её тем, чего в ней не было.
   */
  async upload(read: () => Promise<Uint8Array>): Promise<UploadedModel> {
    if (this.isUploading) {
      throw new DomainError('too_many_requests', 'Another model is being uploaded. Try again in a minute')
    }

    this.isUploading = true
    try {
      const { glb, light, roomColor, report } = await processModel(await read())
      const model = await this.queue.run(async () => {
        // Запись — после обоих файлов: сбой посередине оставит лишний файл, его уберёт уборка, но не запись без файла
        const sha256 = await this.modelFiles.save(glb)
        const lightSha256 = light && (await this.modelFiles.save(light))

        return this.repository.save({
          sha256,
          sizeBytes: glb.byteLength,
          lightSha256,
          lightSizeBytes: light && light.byteLength,
          roomColor,
          report,
        })
      })

      return { id: model.id, roomColor: model.roomColor, report: model.report, ...this.links.createBoth(model) }
    } finally {
      this.isUploading = false
    }
  }

  /** Заменяет картинку модели и возвращает её адрес. */
  async setImage(id: string, kind: ImageKind, input: Uint8Array): Promise<string> {
    const image = await encodeImage(input, kind)

    return this.queue.run(async () => {
      const images = await this.repository.findImages(id)

      if (!images) throw new DomainError('not_found', 'Model not found')

      const previous = kind === 'preview' ? images.previewSha256 : images.cutoutSha256
      const sha256 = await this.imageFiles.save(image)

      await this.repository.setImage(id, kind, sha256)
      if (previous !== null && !(await this.repository.findImageKind(previous))) await this.imageFiles.remove(previous)

      return toImageUrl(sha256)
    })
  }

  /** Открывает модель по временной ссылке. База и диск — после подписи: иначе ответ выдал бы, есть ли такая модель. */
  async openModel(sha256: string, query: ModelLinkQuery): Promise<StoredFile & { secondsLeft: number }> {
    const secondsLeft = this.links.verify(sha256, query)
    const file = (await this.repository.has(sha256)) ? await this.modelFiles.open(sha256) : null

    if (!file) throw new DomainError('not_found', 'Model not found')

    return { ...file, secondsLeft }
  }

  /** Открывает миниатюру или вырезку, если на неё ссылается модель. */
  async openImage(sha256: string): Promise<StoredFile & { contentType: string }> {
    const kind = await this.repository.findImageKind(sha256)
    const file = kind ? await this.imageFiles.open(sha256) : null

    if (!kind || !file) throw new DomainError('not_found', 'Image not found')

    return { ...file, contentType: IMAGE_FORMATS[kind].contentType }
  }
}
