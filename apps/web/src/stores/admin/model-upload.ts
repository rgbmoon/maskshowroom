import { inject, injectable } from 'inversify'
import { action, computed, makeObservable, observable, runInAction } from 'mobx'

import { findFileProblem } from '#src/api/admin/utils'
import { TOKENS } from '#src/tokens'

import { RETRYABLE_UPLOAD_REASONS, UPLOAD_STATUS } from './constants'
import type { SessionStore } from './session'
import type { Failure, FileProblem, ModelSource, UploadedModel, UploadStatus } from './types'
import { toFailure } from './utils'

/** Загрузка файла модели: проверка до отправки, прогресс, обработка на сервере, отмена и повтор. */
@injectable()
export class ModelUploadStore {
  @observable status: UploadStatus = UPLOAD_STATUS.idle
  /** Доля отправленного, от 0 до 1, с шагом в процент. */
  @observable progress = 0
  @observable fileName: string | null = null
  /** Почему файл не стали отправлять. */
  @observable problem: FileProblem | null = null
  @observable.ref failure: Failure | null = null

  private readonly source: ModelSource
  private readonly session: Pick<SessionStore, 'confirm' | 'notice'>
  private request: AbortController | null = null
  private file: File | null = null

  constructor(
    @inject(TOKENS.adminModelsApi) source: ModelSource,
    @inject(TOKENS.sessionStore) session: Pick<SessionStore, 'confirm' | 'notice'>
  ) {
    this.source = source
    this.session = session
    makeObservable(this)
  }

  @computed
  get isActive(): boolean {
    return this.status === UPLOAD_STATUS.sending || this.status === UPLOAD_STATUS.processing
  }

  /** Есть ли смысл отправить тот же файл ещё раз. */
  @computed
  get canRetry(): boolean {
    return this.failure !== null && RETRYABLE_UPLOAD_REASONS.has(this.failure.reason)
  }

  /** Загружает файл; прошлая загрузка отменяется. `null` — модель не получена, причина в состоянии стора. */
  @action
  async start(file: File): Promise<UploadedModel | null> {
    this.cancel()
    this.fileName = file.name
    this.failure = null
    this.problem = findFileProblem(file)
    if (this.problem) {
      this.status = UPLOAD_STATUS.failed
      return null
    }

    const request = new AbortController()
    const { signal } = request
    this.request = request
    this.file = file
    this.progress = 0
    this.status = UPLOAD_STATUS.sending

    try {
      await this.session.confirm(signal)
      signal.throwIfAborted()
      const model = await this.source.upload(file, {
        signal,
        onProgress: (share) => {
          if (!signal.aborted) this.reportProgress(share)
        },
      })
      if (signal.aborted) return null
      this.reset()
      return model
    } catch (error) {
      if (signal.aborted) return null
      const failure = toFailure(error)
      runInAction(() => {
        this.failure = failure
        this.status = UPLOAD_STATUS.failed
      })
      this.session.notice(failure)
      return null
    }
  }

  /** Отправляет тот же файл ещё раз. */
  async retry(): Promise<UploadedModel | null> {
    return this.file && this.canRetry ? this.start(this.file) : null
  }

  /** Отменяет идущую загрузку. Отказ прошлой остаётся на экране. */
  @action
  cancel(): void {
    if (this.isActive) this.reset()
  }

  /** Возвращает к исходному состоянию. */
  @action
  reset(): void {
    this.request?.abort()
    this.request = null
    this.file = null
    this.fileName = null
    this.problem = null
    this.failure = null
    this.progress = 0
    this.status = UPLOAD_STATUS.idle
  }

  @action
  private reportProgress(share: number): void {
    this.progress = Math.floor(share * 100) / 100
    if (share === 1) this.status = UPLOAD_STATUS.processing
  }
}
