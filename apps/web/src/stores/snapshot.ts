import { injectable } from 'inversify'
import { action, makeObservable, observable, runInAction } from 'mobx'

import { STAGE_STATUS } from './constants'
import type { SnapshotProblem, SnapshotRequest, SnapshotResult } from './snapshot-types'
import type { StageStatus } from './types'

/**
 * Просьба снять маску: её оставляет панель, а выполняет контроллер сцены. Отчёт несёт просьбу, по которой шла съёмка:
 * ответ на прошлую новой не достаётся.
 */
@injectable()
export class SnapshotStore {
  @observable.ref request: SnapshotRequest | null = null

  private canShoot = true
  private answer: ((result: SnapshotResult) => void) | null = null

  constructor() {
    makeObservable(this)
  }

  /** Сцена не запустилась — снимать некому, и ждать её не надо. */
  setStage(stage: StageStatus): void {
    this.canShoot = stage === STAGE_STATUS.loading || stage === STAGE_STATUS.ready
    if (!this.canShoot) this.answer?.({ problem: 'no_3d' })
  }

  /** Просит снимки и ждёт их, в том числе пока грузятся сцена и маска. Прошлую просьбу отменяет тот, кто её оставил. */
  @action
  async take(content: SnapshotRequest, signal: AbortSignal): Promise<SnapshotResult> {
    signal.throwIfAborted()
    if (!this.canShoot) return { problem: 'no_3d' }

    // Новый объект: повтор с теми же данными — тоже новая просьба
    const request = { ...content }
    this.request = request
    try {
      return await new Promise<SnapshotResult>((resolve, reject) => {
        this.answer = resolve
        signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true })
      })
    } finally {
      runInAction(() => {
        if (this.request === request) this.request = null
      })
    }
  }

  report(request: SnapshotRequest, result: SnapshotResult): void {
    if (this.request === request) this.answer?.(result)
  }

  reportProblem(request: SnapshotRequest, problem: SnapshotProblem): void {
    this.report(request, { problem })
  }
}
