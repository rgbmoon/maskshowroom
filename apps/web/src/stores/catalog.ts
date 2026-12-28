import { inject, injectable } from 'inversify'
import { action, makeObservable, observable, runInAction } from 'mobx'

import { TOKENS } from '#src/tokens'

import { CATALOG_STATUS } from './constants'
import type { CatalogItems, CatalogSource, CatalogStatus } from './types'

/** Каталог масок и состояние его загрузки. */
@injectable()
export class CatalogStore {
  @observable status: CatalogStatus = CATALOG_STATUS.idle
  @observable.ref items: CatalogItems = []

  private readonly source: CatalogSource
  private request: AbortController | null = null

  constructor(@inject(TOKENS.showroomsApi) source: CatalogSource) {
    this.source = source
    makeObservable(this)
  }

  /** Загружает список заново; прошлая загрузка отменяется и состояние уже не меняет. */
  @action
  async load(): Promise<void> {
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    this.status = CATALOG_STATUS.loading

    try {
      const { items } = await this.source.list(request.signal)
      if (request.signal.aborted) return
      runInAction(() => {
        this.items = items
        this.status = CATALOG_STATUS.ready
      })
    } catch {
      // Причину посетителю не показываем: ему доступен только повтор
      if (request.signal.aborted) return
      runInAction(() => {
        this.status = CATALOG_STATUS.error
      })
    }
  }
}
