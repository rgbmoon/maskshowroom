import { inject, injectable } from 'inversify'
import { action, computed, makeObservable, observable, runInAction } from 'mobx'

import type { SnapshotStore } from '#src/stores/snapshot'
import type { MaskPictures, SnapshotRequest } from '#src/stores/snapshot-types'
import { TOKENS } from '#src/tokens'

import { PICTURES_STATUS } from './constants'
import type { SessionStore } from './session'
import type { PicturesProblem, PicturesStatus, PictureSource, PictureUrls } from './types'
import { toFailure } from './utils'

/** Картинки маски для сайта: просит снимки у сцены и отправляет их на сервер. */
@injectable()
export class PicturesStore {
  @observable status: PicturesStatus = PICTURES_STATUS.idle
  @observable.ref problem: PicturesProblem | null = null

  private readonly snapshots: Pick<SnapshotStore, 'take'>
  private readonly source: PictureSource
  private readonly session: Pick<SessionStore, 'notice'>
  private request: AbortController | null = null
  /** Снятое, но не принятое сервером: для повтора снимать заново не нужно. */
  private unsent: { modelId: string; pictures: MaskPictures } | null = null

  constructor(
    @inject(TOKENS.snapshotStore) snapshots: Pick<SnapshotStore, 'take'>,
    @inject(TOKENS.adminModelsApi) source: PictureSource,
    @inject(TOKENS.sessionStore) session: Pick<SessionStore, 'notice'>
  ) {
    this.snapshots = snapshots
    this.source = source
    this.session = session
    makeObservable(this)
  }

  @computed
  get isActive(): boolean {
    return this.status === PICTURES_STATUS.taking || this.status === PICTURES_STATUS.sending
  }

  /**
   * Снимает маску и отправляет картинки; прошлая съёмка отменяется. `null` — картинок на сервере нет, причина в
   * `problem`, а у отменённой причины нет.
   */
  @action
  async take(modelId: string, content: SnapshotRequest): Promise<PictureUrls | null> {
    this.reset()
    const { signal } = this.start(PICTURES_STATUS.taking)

    try {
      const result = await this.snapshots.take(content, signal)
      if (signal.aborted) return null
      if ('problem' in result) {
        this.fail({ kind: result.problem })
        return null
      }
      this.unsent = { modelId, pictures: result.pictures }
      return await this.send(modelId, result.pictures, signal)
    } catch (error) {
      if (signal.aborted) return null
      throw error
    }
  }

  /** Отправляет ещё раз уже снятое. `null` — отправлять нечего или снова не вышло. */
  async resend(): Promise<PictureUrls | null> {
    if (!this.unsent || this.isActive) return null
    const { modelId, pictures } = this.unsent
    return this.send(modelId, pictures, this.start(PICTURES_STATUS.sending).signal)
  }

  /** Осталось ли снятое, которое не дошло до сервера. */
  get hasUnsent(): boolean {
    return this.unsent !== null
  }

  /** Отменяет съёмку и отправку и забывает прошлую неудачу. */
  @action
  reset(): void {
    this.request?.abort()
    this.request = null
    this.unsent = null
    this.problem = null
    this.status = PICTURES_STATUS.idle
  }

  private async send(
    modelId: string,
    { preview, cutout }: MaskPictures,
    signal: AbortSignal
  ): Promise<PictureUrls | null> {
    runInAction(() => {
      this.status = PICTURES_STATUS.sending
    })
    try {
      const [{ previewUrl }, { cutoutUrl }] = await Promise.all([
        this.source.setPreview(modelId, preview, signal),
        this.source.setCutout(modelId, cutout, signal),
      ])
      if (signal.aborted) return null
      this.finish()
      return { previewUrl, cutoutUrl }
    } catch (error) {
      if (signal.aborted) return null
      const failure = toFailure(error)
      this.fail({ kind: 'not_sent', failure })
      this.session.notice(failure)
      return null
    }
  }

  @action
  private start(status: PicturesStatus): AbortController {
    this.request = new AbortController()
    this.problem = null
    this.status = status
    return this.request
  }

  @action
  private finish(): void {
    this.unsent = null
    this.status = PICTURES_STATUS.ready
  }

  @action
  private fail(problem: PicturesProblem): void {
    this.problem = problem
    this.status = PICTURES_STATUS.failed
  }
}
