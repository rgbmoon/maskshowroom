import { inject, injectable } from 'inversify'
import type { Object3D } from 'three'

import { FIGURE_RIG } from '#src/assets/figure/rig'
import { LiveController } from '#src/engine/live-controller'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { Ticker } from '#src/engine/ticker'
import type { ModelLoader } from '#src/engine/types'
import { disposeObject } from '#src/engine/utils'
import type { MaskStore } from '#src/stores/mask'
import { TOKENS } from '#src/tokens'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import { createPalette } from '#src/utils/palette'
import type { FigureView } from '#src/views/figure'
import type { RoomView } from '#src/views/room'

import { FIGURE_URL, FIGURE_WAIT } from './constants'

/** Загружает фигуру, одну на всё время страницы, и красит её вслед за комнатой. Смена маски модель не трогает. */
@injectable()
export class FigureController extends LiveController {
  private readonly store: Pick<MaskStore, 'shown'>
  private readonly loader: ModelLoader
  private readonly view: FigureView
  private readonly room: RoomView
  private readonly ticker: Pick<Ticker, 'add' | 'invalidate'>
  private readonly url: string
  private readonly lifetime = new AbortController()
  private loading: Promise<void> | null = null
  private hasFigure = false
  /** Фигура не успела к маске: следующие её уже не ждут. */
  private isLate = false

  constructor(
    @inject(TOKENS.maskStore) store: Pick<MaskStore, 'shown'>,
    @inject(TOKENS.glbLoader) loader: ModelLoader,
    @inject(TOKENS.figureView) view: FigureView,
    @inject(TOKENS.roomView) room: RoomView,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'add' | 'invalidate'>,
    @inject(TOKENS.window) window: Pick<Window, 'matchMedia'>
  ) {
    super()
    this.store = store
    this.loader = loader
    this.view = view
    this.room = room
    this.ticker = ticker
    this.url = window.matchMedia('(pointer: coarse)').matches ? FIGURE_URL.touch : FIGURE_URL.desktop
  }

  mount(): void {
    this.prepare()
    this.watch(
      () => this.store.shown?.roomColor ?? NEUTRAL_ROOM_COLOR,
      (color) => {
        this.view.setColor(createPalette(color).figure)
        this.ticker.invalidate()
      }
    )
    this.watch(
      () => this.store.shown,
      () => this.dress()
    )
  }

  /** Начинает загрузку, если фигуры ещё нет: в том числе заново, когда прошлая не удалась. */
  prepare(): void {
    if (!this.hasFigure) this.loading ??= this.load()
  }

  /**
   * Ждёт, пока фигура загрузится, но не дольше `FIGURE_WAIT` и пока маску не отменили. Ошибкой не заканчивается: без
   * фигуры маска показывается одна.
   */
  async wait(signal: AbortSignal): Promise<void> {
    if (!this.loading || this.isLate || signal.aborted) return
    let stop = () => {}
    const limit = new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true })
      let left = FIGURE_WAIT
      stop = this.ticker.add((delta) => {
        left -= delta
        if (left > 0) return
        this.isLate = true
        resolve()
      })
    })
    await Promise.race([this.loading, limit])
    stop()
  }

  override destroy(): void {
    super.destroy()
    this.lifetime.abort()
    this.room.setSoles([])
    this.view.destroy()
  }

  private async load(): Promise<void> {
    const { signal } = this.lifetime
    let model: Object3D | null = null

    try {
      model = await this.loader.load({ url: this.url }, { signal })
      signal.throwIfAborted()
      this.view.setModel(model, FIGURE_RIG)
      this.hasFigure = true
    } catch (error) {
      if (model) disposeObject(model)
      if (signal.aborted) return
      // Посетителю не сообщаем: маска видна и без фигуры. Ошибка в коде уходит в общий обработчик страницы
      if (!(error instanceof ModelLoadError)) window.reportError(error)
    } finally {
      this.loading = null
      this.isLate = false
    }
  }

  /**
   * Маска на сцене сменилась. Фигура появляется только в этот миг: опоздавшая не возникает под уже надетой маской. Шнур
   * виден вместе с маской, тени под стопами — вместе с фигурой.
   */
  private dress(): void {
    this.view.setMasked(this.store.shown !== null)
    this.room.setSoles(this.view.soles)
    this.ticker.invalidate()
  }
}
