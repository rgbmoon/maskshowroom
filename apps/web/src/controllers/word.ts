import { inject, injectable } from 'inversify'

import { LiveController } from '#src/engine/live-controller'
import type { Ticker } from '#src/engine/ticker'
import type { MaskStore } from '#src/stores/mask'
import type { ViewStore } from '#src/stores/view'
import { TOKENS } from '#src/tokens'
import type { Typesetter } from '#src/views/typesetter'
import type { WordView } from '#src/views/word'

import type { CameraController } from './camera'
import type { Size } from './types'
import { wallPlacer, wordOpacity, wordZone } from './wave-utils'

/**
 * Пишет на стене название маски и держит его на месте при любом масштабе. Набирает заново, только когда изменились само
 * название или место под него.
 */
@injectable()
export class WordController extends LiveController {
  private readonly store: Pick<MaskStore, 'shownTitle' | 'captionBottom'>
  private readonly target: Pick<ViewStore, 'insets'>
  private readonly view: WordView
  private readonly typesetter: Pick<Typesetter, 'load' | 'typeset'>
  private readonly camera: Pick<CameraController, 'view'>
  private readonly ticker: Pick<Ticker, 'invalidate'>
  private size: Size | null = null
  private isReady = false
  /** Чужое название, которое показывает тур. */
  private guest: string | null = null
  /** Что и под какое место набрано: на стене и на прежней надписи. */
  private written = ''
  private previous = ''

  constructor(
    @inject(TOKENS.maskStore) store: Pick<MaskStore, 'shownTitle' | 'captionBottom'>,
    @inject(TOKENS.viewStore) target: Pick<ViewStore, 'insets'>,
    @inject(TOKENS.wordView) view: WordView,
    @inject(TOKENS.typesetter) typesetter: Pick<Typesetter, 'load' | 'typeset'>,
    @inject(TOKENS.cameraController) camera: Pick<CameraController, 'view'>,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'invalidate'>
  ) {
    super()
    this.store = store
    this.target = target
    this.view = view
    this.typesetter = typesetter
    this.camera = camera
    this.ticker = ticker
  }

  mount(): void {
    void this.load()
    this.watch(
      () => [this.store.shownTitle, this.store.captionBottom, this.target.insets],
      () => this.ticker.invalidate()
    )
  }

  /** Размер канваса в CSS-пикселях. */
  resize(width: number, height: number): void {
    this.size = { width, height }
  }

  /** Ставит надпись под текущий кадр. Вызывается перед каждой отрисовкой сцены. */
  place(): void {
    if (!this.size || !this.isReady) return
    const viewport = { ...this.size, insets: this.target.insets }
    const { zoom } = this.camera.view

    const title = this.guest ?? this.store.shownTitle
    const zone = wordZone(viewport, this.store.captionBottom)
    const writing = JSON.stringify([title, zone])
    if (writing !== this.written) {
      this.written = writing
      this.view.write(title === null ? null : this.typesetter.typeset(title, zone))
    }
    this.view.place(wallPlacer(viewport, zoom), wordOpacity(zoom))
  }

  /** Начинается волна: текущая надпись остаётся снаружи круга. `guest` — что писать внутри вместо названия маски. */
  keepPrevious(guest: string | null = null): void {
    this.view.keepPrevious()
    this.previous = this.written
    this.written = ''
    this.guest = guest
  }

  /** Волна прошла: прежней надписи больше нет. */
  dropPrevious(): void {
    this.view.dropPrevious()
  }

  /** Волна закрылась обратно: прежняя надпись снова одна. */
  restorePrevious(): void {
    this.view.restorePrevious()
    this.written = this.previous
    this.guest = null
  }

  override destroy(): void {
    super.destroy()
    this.view.destroy()
  }

  private async load(): Promise<void> {
    await this.typesetter.load()
    this.isReady = true
    this.ticker.invalidate()
  }
}
