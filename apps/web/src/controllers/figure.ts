import { inject, injectable } from 'inversify'
import type { Object3D } from 'three'

import { FIGURE_RIG } from '#src/assets/figure/rig'
import { LiveController } from '#src/engine/live-controller'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { StageGestures } from '#src/engine/stage-gestures'
import type { Ticker } from '#src/engine/ticker'
import type { FrameOptions, ModelLoader, StagePointer } from '#src/engine/types'
import { disposeObject } from '#src/engine/utils'
import type { MaskStore } from '#src/stores/mask'
import type { ViewStore } from '#src/stores/view'
import { TOKENS } from '#src/tokens'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import { createPalette } from '#src/utils/palette'
import { STILL_BODY } from '#src/views/constants'
import type { FigureView } from '#src/views/figure'
import type { RoomView } from '#src/views/room'

import { BodyMotion } from './body-motion'
import type { CameraController } from './camera'
import { FIGURE_FRAMES, FIGURE_URL, FIGURE_WAIT } from './constants'

/**
 * Загружает фигуру, одну на всё время страницы, красит её вслед за комнатой и двигает тело вслед за поворотом, курсором и
 * временем. Сам поворот ведёт камера. Смена маски модель не трогает.
 */
@injectable()
export class FigureController extends LiveController {
  private readonly store: Pick<MaskStore, 'shown'>
  private readonly loader: ModelLoader
  private readonly view: FigureView
  private readonly room: RoomView
  private readonly ticker: Pick<Ticker, 'add' | 'invalidate' | 'renew' | 'isIdleAllowed'>
  private readonly url: string
  private readonly target: Pick<ViewStore, 'turn' | 'tilt' | 'zoom'>
  private readonly gestures: Pick<StageGestures, 'watchPointer'>
  private readonly camera: Pick<CameraController, 'view'>
  private readonly reducedMotion: MediaQueryList
  private readonly lifetime = new AbortController()
  private loading: Promise<void> | null = null
  private hasFigure = false
  /** Фигура не успела к маске: следующие её уже не ждут. */
  private isLate = false
  /** Фигура стоит на сцене в маске. */
  private isWorn = false

  private readonly motion = new BodyMotion()
  /** Движется ли фигура сама. С `prefers-reduced-motion` и без маски она поворачивается целиком, как статуэтка. */
  private isAlive = false
  private pointer: StagePointer = { point: null, isTouch: false, isHeld: false }
  private stopFrames: (() => void) | null = null
  private stopWatching: (() => void) | null = null

  constructor(
    @inject(TOKENS.maskStore) store: Pick<MaskStore, 'shown'>,
    @inject(TOKENS.glbLoader) loader: ModelLoader,
    @inject(TOKENS.figureView) view: FigureView,
    @inject(TOKENS.roomView) room: RoomView,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'add' | 'invalidate' | 'renew' | 'isIdleAllowed'>,
    @inject(TOKENS.isTouchDevice) isTouchDevice: boolean,
    @inject(TOKENS.viewStore) target: Pick<ViewStore, 'turn' | 'tilt' | 'zoom'>,
    @inject(TOKENS.stageGestures) gestures: Pick<StageGestures, 'watchPointer'>,
    @inject(TOKENS.cameraController) camera: Pick<CameraController, 'view'>,
    @inject(TOKENS.window) window: Pick<Window, 'matchMedia'>
  ) {
    super()
    this.store = store
    this.loader = loader
    this.view = view
    this.room = room
    this.ticker = ticker
    this.url = isTouchDevice ? FIGURE_URL.touch : FIGURE_URL.desktop
    this.target = target
    this.gestures = gestures
    this.camera = camera
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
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
    this.watch(
      () => [this.target.turn, this.target.tilt, this.target.zoom],
      () => this.touch()
    )
    this.stopWatching = this.gestures.watchPointer((pointer) => this.follow(pointer))
    this.reducedMotion.addEventListener('change', this.onReducedMotionChange)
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
    this.stopWatching?.()
    this.reducedMotion.removeEventListener('change', this.onReducedMotionChange)
    this.freeze()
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
    this.isWorn = this.hasFigure && this.store.shown !== null
    if (!this.isWorn) this.freeze()
    else if (this.isAlive) {
      this.motion.nod()
      this.touch()
    } else this.enliven()
    if (this.store.shown) this.ticker.renew()
    else this.ticker.invalidate()
  }

  private readonly onReducedMotionChange = (): void => {
    if (this.reducedMotion.matches) this.freeze()
    else if (this.isWorn) this.enliven()
    this.ticker.invalidate()
  }

  /** Начинает движение со стойки. */
  private enliven(): void {
    if (this.reducedMotion.matches) return
    this.isAlive = true
    this.motion.reset(this.camera.view.turn)
    this.requestFrames()
  }

  /** Возвращает тело в стойку: дальше оно только поворачивается вместе с узлом. */
  private freeze(): void {
    this.isAlive = false
    this.stopFrames?.()
    this.stopFrames = null
    this.view.setOffsets(STILL_BODY)
  }

  /** Посетитель повернул, наклонил или приблизил фигуру. */
  private touch(): void {
    if (!this.isAlive) return
    this.motion.touch()
    this.requestFrames()
  }

  private follow(pointer: StagePointer): void {
    const isGrabbed = pointer.isHeld !== this.pointer.isHeld
    this.pointer = pointer
    if (!this.isAlive) return
    if (isGrabbed) this.motion.touch()
    else this.motion.wake()
    this.requestFrames()
  }

  private readonly update = (delta: number): void => {
    this.motion.step(delta, this.camera.view, this.pointer, this.ticker.isIdleAllowed)
    this.view.setOffsets(this.motion.offsets)
    this.requestFrames()
  }

  /** Просит столько кадров, сколько нужно движению; спящей фигуре — ни одного. */
  private requestFrames(): void {
    const { frames } = this
    if (frames) this.stopFrames = this.ticker.add(this.update, frames)
    else {
      this.stopFrames?.()
      this.stopFrames = null
    }
  }

  private get frames(): FrameOptions | null {
    if (this.pointer.isHeld) return FIGURE_FRAMES.held
    if (this.motion.isMoving) return FIGURE_FRAMES.moving
    return this.motion.isAsleep ? null : FIGURE_FRAMES.idle
  }
}
