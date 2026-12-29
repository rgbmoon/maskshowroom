import { inject, injectable } from 'inversify'
import { action, makeObservable, observable, runInAction } from 'mobx'

import { TOKENS } from '#src/tokens'

import { LOAD_STATUS } from './constants'
import type { SessionStore } from './session'
import type { Deletion, ListNotice, LoadStatus, ShowroomItem, ShowroomListSource } from './types'
import { toFailure } from './utils'

/** Список шоурумов и удаление с подтверждением. */
@injectable()
export class ShowroomListStore {
  @observable status: LoadStatus = LOAD_STATUS.loading
  @observable.ref items: readonly ShowroomItem[] = []
  @observable.ref deletion: Deletion | null = null
  /** О чём сказать над списком. */
  @observable.ref notice: ListNotice | null = null

  private readonly source: ShowroomListSource
  private readonly session: Pick<SessionStore, 'notice'>
  private request: AbortController | null = null

  constructor(
    @inject(TOKENS.adminShowroomsApi) source: ShowroomListSource,
    @inject(TOKENS.sessionStore) session: Pick<SessionStore, 'notice'>
  ) {
    this.source = source
    this.session = session
    makeObservable(this)
  }

  /** Загружает список заново; прошлая загрузка отменяется и состояние уже не меняет. */
  @action
  async load(): Promise<void> {
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    this.status = LOAD_STATUS.loading

    try {
      const { items } = await this.source.list(request.signal)
      if (request.signal.aborted) return
      runInAction(() => {
        this.items = items
        this.status = LOAD_STATUS.ready
      })
    } catch (error) {
      if (request.signal.aborted) return
      runInAction(() => {
        this.status = LOAD_STATUS.failed
      })
      this.session.notice(toFailure(error))
    }
  }

  /** Список больше не показан: ответ не нужен, вопрос об удалении снят. */
  @action
  leave(): void {
    this.request?.abort()
    this.cancelDeletion()
  }

  /** Меняет сообщение над списком, `null` убирает его. */
  @action
  announce(notice: ListNotice | null): void {
    this.notice = notice
  }

  /** Спрашивает подтверждение. */
  @action
  askDeletion({ id, title }: Pick<ShowroomItem, 'id' | 'title'>): void {
    if (this.deletion?.isRunning) return
    this.notice = null
    this.deletion = { id, title, isRunning: false, failure: null }
  }

  /** Начатое удаление уже не отменить. */
  @action
  cancelDeletion(): void {
    if (!this.deletion?.isRunning) this.deletion = null
  }

  @action
  async confirmDeletion(): Promise<void> {
    if (!this.deletion || this.deletion.isRunning) return

    const { id, title } = this.deletion
    this.deletion = { id, title, isRunning: true, failure: null }
    try {
      await this.source.delete(id, new AbortController().signal)
      this.finishDeletion(id, title)
    } catch (error) {
      const failure = toFailure(error)
      if (failure.reason === 'not_found') {
        // Удалили в другой вкладке: владелец хотел того же
        this.finishDeletion(id, title)
        return
      }
      runInAction(() => {
        this.deletion = { id, title, isRunning: false, failure }
      })
      this.session.notice(failure)
    }
  }

  @action
  private finishDeletion(id: string, title: string): void {
    this.items = this.items.filter((item) => item.id !== id)
    this.deletion = null
    this.notice = { kind: 'deleted', title }
  }
}
