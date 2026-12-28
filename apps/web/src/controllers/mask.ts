import { inject, injectable } from 'inversify'

import { LiveController } from '#src/engine/live-controller'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { Ticker } from '#src/engine/ticker'
import type { ModelLoader } from '#src/engine/types'
import { disposeObject } from '#src/engine/utils'
import type { MaskStore } from '#src/stores/mask'
import type { MaskShowroom } from '#src/stores/types'
import { TOKENS } from '#src/tokens'
import type { MaskView } from '#src/views/mask'

import { LINK_EXPIRED_STATUS } from './constants'

/** Показывает маску, выбранную в сторе. Прежняя остаётся на экране, пока новая не готова, и при ошибке тоже. */
@injectable()
export class MaskController extends LiveController {
  private readonly store: MaskStore
  private readonly loader: ModelLoader
  private readonly view: MaskView
  private readonly ticker: Pick<Ticker, 'invalidate'>
  private loading: AbortController | null = null

  constructor(
    @inject(TOKENS.maskStore) store: MaskStore,
    @inject(TOKENS.glbLoader) loader: ModelLoader,
    @inject(TOKENS.maskView) view: MaskView,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'invalidate'>
  ) {
    super()
    this.store = store
    this.loader = loader
    this.view = view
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
  }

  override destroy(): void {
    super.destroy()
    this.loading?.abort()
    this.view.destroy()
  }

  private async show(showroom: MaskShowroom): Promise<void> {
    const loading = new AbortController()
    this.loading = loading
    const { signal } = loading

    try {
      const model = await this.loader.load(showroom.model, {
        signal,
        onProgress: (share) => this.store.reportProgress(showroom, share),
      })
      // Отмена могла прийти, когда загрузчик уже отдал модель
      if (signal.aborted) {
        disposeObject(model)
        return
      }

      this.view.setModel(model)
      this.view.setFit(showroom.fit)
      this.ticker.invalidate()
      this.store.reportReady(showroom)
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof ModelLoadError && error.status === LINK_EXPIRED_STATUS) {
        await this.store.reportExpired(showroom)
      } else {
        this.store.reportError(showroom)
      }
    }
  }
}
