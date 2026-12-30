import { inject, injectable } from 'inversify'
import type { Object3D } from 'three'

import { LiveController } from '#src/engine/live-controller'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { Ticker } from '#src/engine/ticker'
import type { ModelLoader } from '#src/engine/types'
import { disposeObject } from '#src/engine/utils'
import type { MaskStore } from '#src/stores/mask'
import type { MaskContent } from '#src/stores/types'
import { TOKENS } from '#src/tokens'
import type { MaskView } from '#src/views/mask'

import { LINK_EXPIRED_STATUS } from './constants'
import type { FigureController } from './figure'
import type { WaveController } from './wave'

/**
 * Показывает маску, выбранную в сторе, с посадкой, которую меняют на лету. Прежняя остаётся на экране, пока новая не
 * готова, и при ошибке тоже. Готовая маска недолго ждёт фигуру, чтобы показаться вместе с ней, и конца прошлой волны.
 */
@injectable()
export class MaskController extends LiveController {
  private readonly store: MaskStore
  private readonly loader: ModelLoader
  private readonly view: MaskView
  private readonly figure: Pick<FigureController, 'prepare' | 'wait'>
  private readonly wave: Pick<WaveController, 'settle' | 'wear'>
  private readonly ticker: Pick<Ticker, 'invalidate'>
  private loading: AbortController | null = null
  private hasModel = false

  constructor(
    @inject(TOKENS.maskStore) store: MaskStore,
    @inject(TOKENS.glbLoader) loader: ModelLoader,
    @inject(TOKENS.maskView) view: MaskView,
    @inject(TOKENS.figureController) figure: Pick<FigureController, 'prepare' | 'wait'>,
    @inject(TOKENS.waveController) wave: Pick<WaveController, 'settle' | 'wear'>,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'invalidate'>
  ) {
    super()
    this.store = store
    this.loader = loader
    this.view = view
    this.figure = figure
    this.wave = wave
    this.ticker = ticker
  }

  mount(): void {
    this.watch(
      () => this.store.showroom,
      (showroom) => {
        this.loading?.abort()
        if (showroom) void this.show(showroom)
      }
    )
    this.watch(
      () => this.store.fit,
      (fit) => {
        if (!fit || !this.hasModel) return
        this.view.setFit(fit)
        this.ticker.invalidate()
      }
    )
    this.watch(
      () => this.store.shown === null,
      (isCleared) => {
        if (!isCleared || !this.hasModel) return
        this.view.setModel(null)
        this.hasModel = false
        this.ticker.invalidate()
      }
    )
  }

  override destroy(): void {
    super.destroy()
    this.loading?.abort()
    this.view.destroy()
  }

  private async show(showroom: MaskContent): Promise<void> {
    const loading = new AbortController()
    this.loading = loading
    const { signal } = loading
    let model: Object3D | null = null

    try {
      this.figure.prepare()
      model = await this.loader.load(showroom.model, {
        signal,
        onProgress: (share) => this.store.reportProgress(showroom, share),
      })
      await this.figure.wait(signal)
      await this.wave.settle(signal)
      // Отмена могла прийти, когда загрузчик уже отдал модель
      signal.throwIfAborted()
      // Пока модель грузилась, посадку могли поменять
      this.wave.wear(model, this.store.fit ?? showroom.fit)
      this.hasModel = true
    } catch (error) {
      if (model) disposeObject(model)
      if (signal.aborted) return
      if (error instanceof ModelLoadError && error.status === LINK_EXPIRED_STATUS) {
        await this.store.reportExpired(showroom)
        return
      }

      this.store.reportError(showroom)
      // Не загрузка, а ошибка в коде: посетитель видит отказ, причина уходит в общий обработчик страницы
      if (!(error instanceof ModelLoadError)) window.reportError(error)
      return
    }

    this.ticker.invalidate()
    this.store.reportReady(showroom)
  }
}
