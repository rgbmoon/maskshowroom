import { createHash } from 'node:crypto'

import { Inject, Injectable } from '@nestjs/common'

import { DomainError } from '#src/domain-error'
import type { ModelStorage, StoredFile } from '#src/storage/types'
import { toImageUrl } from '#src/utils'
import { MASK_FILE_KINDS } from '@maskshowroom/contracts/models'
import type {
  ImportedModel,
  ImportModelRequest,
  MaskFileKind,
  MaskFileParams,
  ModelLinkQuery,
  UploadedModel,
} from '@maskshowroom/contracts/models'

import { IMAGE_FILES, IMAGE_FORMATS, MODEL_FILES } from './constants'
import { checkPreparedImage, encodeImage } from './encode-image'
import { FileQueue } from './file-queue'
import { ModelsRepository } from './models.repository'
import { checkPreparedModel } from './processing/check-prepared-model'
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
    const model = await this.runAlone(async () => {
      const { glb, light, roomColor, report } = await processModel(await read())

      return this.queue.run(async () => {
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
    })

    return { id: model.id, roomColor: model.roomColor, report: model.report, ...this.links.createBoth(model) }
  }

  /**
   * Сохраняет байт в байт файл, который подготовил другой сайт. Записи о нём ещё нет: не появится за сутки — файл
   * удалит уборка.
   */
  async importFile({ kind, sha256 }: MaskFileParams, read: () => Promise<Uint8Array>): Promise<void> {
    await this.runAlone(async () => {
      const file = await read()

      if (createHash('sha256').update(file).digest('hex') !== sha256) {
        throw new DomainError('validation_failed', 'The file arrived damaged. Send it again')
      }

      await (kind === 'model' || kind === 'light' ? checkPreparedModel(file) : checkPreparedImage(file, kind))
      await this.queue.run(() => this.storageOf(kind).save(file))
    })
  }

  /** Записывает модель другого сайта, если все её файлы уже здесь. Иначе говорит, каких не хватает. */
  importModel({ files, roomColor, report }: ImportModelRequest): Promise<ImportedModel> {
    // В очереди: между проверкой файлов и записью их не удалит уборка
    return this.queue.run(async () => {
      const sizes = new Map<MaskFileKind, number>()

      for (const kind of MASK_FILE_KINDS) {
        const sha256 = files[kind]
        const size = sha256 && (await this.storageOf(kind).sizeOf(sha256))

        if (size) sizes.set(kind, size)
      }

      const missing = MASK_FILE_KINDS.filter((kind) => files[kind] !== null && !sizes.has(kind))
      const sizeBytes = sizes.get('model')

      if (sizeBytes === undefined || missing.length > 0) return { status: 'files_missing', files: missing }

      const id = await this.repository.import({
        sha256: files.model,
        sizeBytes,
        lightSha256: files.light,
        lightSizeBytes: sizes.get('light') ?? null,
        previewSha256: files.preview,
        cutoutSha256: files.cutout,
        roomColor,
        report,
      })

      return { status: 'saved', id }
    })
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

  /** Занимает единственное место для больших файлов: вместе с обработкой второй файл не поместился бы в память. */
  private async runAlone<T>(work: () => Promise<T>): Promise<T> {
    if (this.isUploading) {
      throw new DomainError('too_many_requests', 'Another model is being uploaded. Try again in a minute')
    }

    this.isUploading = true
    try {
      return await work()
    } finally {
      this.isUploading = false
    }
  }

  private storageOf(kind: MaskFileKind): ModelStorage {
    return kind === 'model' || kind === 'light' ? this.modelFiles : this.imageFiles
  }
}
