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

  /** Маска, чью плитку нажали последней: к ней вернётся фокус. Экран от неё не зависит, поэтому поле обычное. */
  lastOpenedId: string | null = null

  private readonly source: CatalogSource
  private request: AbortController | null = null

  constructor(@inject(TOKENS.showroomsApi) source: CatalogSource) {
    this.source = source
    makeObservable(this)
  }

  /** Маска из загруженного списка. */
  find(id: string): CatalogItems[number] | undefined {
    return this.items.find((item) => item.id === id)
  }

  /** Загружает список, если его ещё нет: между страницами сайта он остаётся прежним. */
  async open(): Promise<void> {
    if (this.status === CATALOG_STATUS.idle || this.status === CATALOG_STATUS.error) await this.load()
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
