import { inject, injectable } from 'inversify'
import { action, computed, makeObservable, observable, runInAction } from 'mobx'

import { TOKENS } from '#src/tokens'

import { MASK_STATUS, STAGE_STATUS } from './constants'
import type { MaskContent, MaskFit, MaskShowroom, MaskSource, MaskStatus, StageStatus } from './types'
import type { MaskWave } from './wave-types'

/**
 * Выбранная маска. Стор получает её данные со ссылкой на модель, контроллер сцены грузит модель и отчитывается методами
 * `report*`. Отчёт несёт данные, по которым шла загрузка: отчёт о прошлом выборе состояние не меняет.
 */
@injectable()
export class MaskStore {
  @observable stage: StageStatus = STAGE_STATUS.loading
  @observable selectedId: string | null = null
  @observable status: MaskStatus = MASK_STATUS.idle
  /** Доля загрузки модели, от 0 до 1, с шагом в процент. */
  @observable progress = 0
  /** `null`, пока данные выбранной маски не пришли. */
  @observable.ref showroom: MaskContent | null = null
  /** Маска, которая сейчас на экране: пока грузится следующая и при ошибке это прежняя. По ней красится комната. */
  @observable.ref shown: MaskContent | null = null
  /** Чья маска на экране. `null`, когда экран пуст или на нём модель без публичной записи. */
  @observable shownId: string | null = null
  /** Название маски на экране. `null` там же, где и `shownId`. */
  @observable shownTitle: string | null = null
  /** Волна, которой прежняя маска сменяется новой. Ведёт её сцена, `null` — её нет. */
  @observable.ref wave: MaskWave | null = null
  /** До какой высоты сверху дотягивается подпись страницы, CSS-пиксели: название на стене встаёт под ней. */
  @observable captionBottom = 0
  /** Выбор, который не загрузился. Помним его и после возврата к маске на экране, до следующей загрузки. */
  @observable failedId: string | null = null
  /** Посадка, которую меняют на лету; `null` — посадка из данных маски. */
  @observable.ref fit: MaskFit | null = null

  private readonly source: MaskSource
  private readonly isTouchDevice: boolean
  private request: AbortController | null = null
  /** Название маски, которая грузится. */
  private title: string | null = null
  private linkRenewed = false

  constructor(
    @inject(TOKENS.showroomsApi) source: MaskSource,
    @inject(TOKENS.isTouchDevice) isTouchDevice: boolean = false
  ) {
    this.source = source
    this.isTouchDevice = isTouchDevice
    makeObservable(this)
  }

  /** `false`, когда показать маску уже не получится. */
  @computed
  get canShow(): boolean {
    return this.stage === STAGE_STATUS.loading || this.stage === STAGE_STATUS.ready
  }

  /** Цвет комнаты, по которому красится страница: до конца волны прежний. `null`, пока маски на экране нет. */
  @computed
  get pageColor(): string | null {
    return this.wave?.from ?? this.shown?.roomColor ?? null
  }

  /**
   * Выбирает маску. Повторный выбор той же маски ничего не меняет, а после ошибки загружает её заново. Выбор маски,
   * которая ещё на экране, только отменяет загрузку следующей или забирает выбор у той, что не загрузилась.
   */
  @action
  async select(id: string): Promise<void> {
    if (!this.canShow) return
    if (id === this.selectedId && this.status !== MASK_STATUS.error) return

    if (id === this.shownId) {
      this.keepShown()
      return
    }

    this.failedId = null
    this.selectedId = id
    this.fit = null
    this.linkRenewed = false
    await this.fetchShowroom(id)
  }

  /** Загружает заново маску, которая не загрузилась. */
  async retry(): Promise<void> {
    if (this.failedId !== null) await this.select(this.failedId)
  }

  /** Показывает модель без публичной записи. Повторный вызов загружает её заново. */
  @action
  preview({ model, fit, roomColor }: MaskContent): void {
    if (!this.canShow) return

    this.request?.abort()
    this.selectedId = null
    this.shownId = null
    this.shownTitle = null
    this.failedId = null
    this.fit = null
    this.progress = 0
    this.status = MASK_STATUS.loading
    // Новый объект: по нему сцена узнаёт о повторе, а отчёты о прошлой загрузке отсеиваются
    this.showroom = { model, fit, roomColor }
  }

  /** Меняет посадку маски на экране; модель заново не загружается. */
  @action
  setFit(fit: MaskFit): void {
    this.fit = fit
  }

  /** Убирает маску и отменяет загрузку. */
  @action
  clear(): void {
    this.request?.abort()
    this.selectedId = null
    this.showroom = null
    this.shown = null
    this.shownId = null
    this.shownTitle = null
    this.failedId = null
    this.fit = null
    this.status = MASK_STATUS.idle
  }

  @action
  setStage(stage: StageStatus): void {
    this.stage = stage
    if (!this.canShow) this.clear()
  }

  @action
  setCaptionBottom(bottom: number): void {
    this.captionBottom = bottom
  }

  @action
  setWave(wave: MaskWave | null): void {
    this.wave = wave
  }

  @action
  reportProgress(showroom: MaskContent, share: number): void {
    if (this.isLoading(showroom)) this.progress = Math.floor(share * 100) / 100
  }

  @action
  reportReady(showroom: MaskContent): void {
    if (!this.isLoading(showroom)) return

    this.shown = showroom
    this.shownId = this.selectedId
    this.shownTitle = this.selectedId === null ? null : this.title
    this.status = MASK_STATUS.ready
  }

  @action
  reportError(showroom: MaskContent): void {
    if (this.isLoading(showroom)) this.fail()
  }

  /**
   * Срок ссылки на модель истёк: один раз берём новую, второй отказ подряд — ошибка. У модели без публичной записи новую
   * ссылку взять негде.
   */
  @action
  async reportExpired(showroom: MaskContent): Promise<void> {
    if (!this.isLoading(showroom)) return
    if (this.linkRenewed || this.selectedId === null) {
      this.fail()
      return
    }

    this.linkRenewed = true
    await this.fetchShowroom(this.selectedId)
  }

  @action
  private async fetchShowroom(id: string): Promise<void> {
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    this.showroom = null
    this.progress = 0
    this.status = MASK_STATUS.loading

    try {
      const showroom = await this.source.get(id, request.signal)
      if (request.signal.aborted) return
      runInAction(() => {
        this.title = showroom.title
        this.showroom = this.isTouchDevice ? toLight(showroom) : showroom
      })
    } catch {
      // Причину посетителю не показываем: ему доступен только повтор
      if (request.signal.aborted) return
      this.fail()
    }
  }

  @action
  private fail(): void {
    this.failedId = this.selectedId
    this.status = MASK_STATUS.error
  }

  private keepShown(): void {
    this.request?.abort()
    this.selectedId = this.shownId
    // Данные отменённой загрузки: сцена бросит её файл, а маску на экране не тронет
    this.showroom = null
    this.progress = 0
    this.status = MASK_STATUS.ready
  }

  private isLoading(showroom: MaskContent): boolean {
    return this.showroom === showroom && this.status === MASK_STATUS.loading
  }
}

/** Телефону — лёгкая версия, если сервер её сделал: полную он может не потянуть. */
const toLight = (showroom: MaskShowroom): MaskShowroom =>
  showroom.lightModel ? { ...showroom, model: showroom.lightModel } : showroom
