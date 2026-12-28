import { Inject, Injectable, Logger } from '@nestjs/common'
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common'

import type { ModelStorage } from '#src/storage/types'

import { CLEANUP_INTERVAL_MS, CLOCK, IMAGE_FILES, MODEL_FILES, TEMPORARY_AGE_MS, UNUSED_AGE_MS } from './constants'
import { FileQueue } from './file-queue'
import { ModelsRepository } from './models.repository'
import type { Clock } from './types'

/** Удаляет брошенное: модели без шоурумов, файлы без записей и остатки оборванных записей. */
@Injectable()
export class CleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CleanupService.name)
  private readonly repository: ModelsRepository
  private readonly modelFiles: ModelStorage
  private readonly imageFiles: ModelStorage
  private readonly queue: FileQueue
  private readonly now: Clock
  private timer: NodeJS.Timeout | undefined
  private running: Promise<void> = Promise.resolve()

  constructor(
    @Inject(ModelsRepository) repository: ModelsRepository,
    @Inject(MODEL_FILES) modelFiles: ModelStorage,
    @Inject(IMAGE_FILES) imageFiles: ModelStorage,
    @Inject(FileQueue) queue: FileQueue,
    @Inject(CLOCK) now: Clock
  ) {
    this.repository = repository
    this.modelFiles = modelFiles
    this.imageFiles = imageFiles
    this.queue = queue
    this.now = now
  }

  /** Запуск сервера уборки не ждёт. */
  onApplicationBootstrap(): void {
    this.start()
    this.timer = setInterval(() => this.start(), CLEANUP_INTERVAL_MS)
  }

  /** Начатую уборку дожидается: соединения с базой закрываются позже. */
  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer)
    await this.running
  }

  /** Убирает один раз. Стоит в общей очереди с загрузками: только что сохранённый файл она не застанет без записи. */
  run(): Promise<void> {
    return this.queue.run(async () => {
      const before = new Date(this.now() - UNUSED_AGE_MS)
      const removed = await this.repository.deleteUnused(before)
      const used = await this.repository.listFiles()
      // Пустая база бывает и у нового сервера, куда ещё не загрузили копию: тогда файлы без записей — это все маски
      const isDatabaseEmpty = used.models.length === 0
      const kept =
        (await this.removeUnused(this.modelFiles, before, removed.models, used.models, isDatabaseEmpty)) +
        (await this.removeUnused(this.imageFiles, before, removed.images, used.images, isDatabaseEmpty))

      if (kept > 0) this.logger.warn(`The database has no models, so ${kept} files without records were kept`)
    })
  }

  private start(): void {
    this.running = this.run().catch((error: unknown) => {
      // Обёртка Drizzle печатает параметры запроса, поэтому в журнал идёт только её причина
      const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error

      this.logger.error(`Cleanup failed: ${reason instanceof Error ? reason.message : 'unknown error'}`)
    })
  }

  /**
   * Файлы удалённых моделей удаляются сразу, остальные без записи — когда состарятся. С `keepStrays` остальные только
   * считаются. Возвращает, сколько файлов без записи оставлено.
   */
  private async removeUnused(
    files: ModelStorage,
    before: Date,
    removed: string[],
    used: string[],
    keepStrays: boolean
  ): Promise<number> {
    const known = new Set(used)

    for (const sha256 of removed.filter((name) => !known.has(name))) await files.remove(sha256)
    await files.removeTemporary(new Date(this.now() - TEMPORARY_AGE_MS))

    const strays = (await files.listOlderThan(before)).filter((name) => !known.has(name))

    if (keepStrays) return strays.length

    for (const sha256 of strays) await files.remove(sha256)

    return 0
  }
}
