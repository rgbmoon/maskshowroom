import { inject, injectable } from 'inversify'
import type { Object3D } from 'three'

import { LiveController } from '#src/engine/live-controller'
import type { Ticker } from '#src/engine/ticker'
import { MASK_STATUS } from '#src/stores/constants'
import type { MaskStore } from '#src/stores/mask'
import type { TourStore } from '#src/stores/tour'
import type { ViewStore } from '#src/stores/view'
import type { MaskLook } from '#src/stores/wave-types'
import { TOKENS } from '#src/tokens'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import type { MaskView } from '#src/views/mask'
import type { FitCorrection } from '#src/views/types'
import type { WaveView } from '#src/views/wave'

import type { CameraController } from './camera'
import type { RoomController } from './room'
import type { Size } from './types'
import { PEEK, PEEK_PAUSE_FRAMES, WAVE_CLOSED, WAVE_FACE, WAVE_HURRY, WAVE_TIME } from './wave-constants'
import { faceScale, peekShare, reachOf, waveShare } from './wave-utils'
import type { WordController } from './word'

/** Комнаты по обе стороны круга. */
type Sides = { readonly from: string; readonly to: string }

/** Смена маски: `share` — доля пути, `isDrawn` — был ли уже кадр с новой маской. */
type Swap = Sides & { readonly kind: 'swap'; share: number; rate: number; isDrawn: boolean }

/** Круг в туре: время от начала показа, меньше нуля — пауза. `closing` — с какой доли радиуса и сколько закрывается. */
type Peek = {
  readonly kind: 'peek'
  readonly look: MaskLook
  time: number
  sides: Sides | null
  closing: { readonly share: number; time: number } | null
}

/**
 * Ведёт круг волны от лица: смену маски и подсказку в туре. Граница одна на комнату, фигуру, надпись, маски и страницу.
 * Пока круг на экране, прежние маска, цвета и надпись живы; после него остаётся одно.
 */
@injectable()
export class WaveController extends LiveController {
  private readonly store: MaskStore
  private readonly tour: Pick<TourStore, 'peek'>
  private readonly target: Pick<ViewStore, 'insets'>
  private readonly camera: Pick<CameraController, 'view'>
  private readonly room: Pick<RoomController, 'keepPrevious' | 'tint'>
  private readonly word: Pick<WordController, 'keepPrevious' | 'dropPrevious' | 'restorePrevious'>
  private readonly mask: MaskView
  private readonly view: WaveView
  private readonly ticker: Pick<Ticker, 'add' | 'invalidate' | 'renew'>
  /** Настройку могут переключить на ходу, поэтому её спрашивают на каждом шаге. */
  private readonly reducedMotion: Pick<MediaQueryList, 'matches'>

  private size: Size = { width: 1, height: 1 }
  private motion: Swap | Peek | null = null
  private stopFrames: (() => void) | null = null
  /** Кто ждёт, пока круг уйдёт с экрана. */
  private readonly waiting = new Set<() => void>()

  constructor(
    @inject(TOKENS.maskStore) store: MaskStore,
    @inject(TOKENS.tourStore) tour: Pick<TourStore, 'peek'>,
    @inject(TOKENS.viewStore) target: Pick<ViewStore, 'insets'>,
    @inject(TOKENS.cameraController) camera: Pick<CameraController, 'view'>,
    @inject(TOKENS.roomController) room: Pick<RoomController, 'keepPrevious' | 'tint'>,
    @inject(TOKENS.wordController) word: Pick<WordController, 'keepPrevious' | 'dropPrevious' | 'restorePrevious'>,
    @inject(TOKENS.maskView) mask: MaskView,
    @inject(TOKENS.waveView) view: WaveView,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'add' | 'invalidate' | 'renew'>,
    @inject(TOKENS.window) window: Pick<Window, 'matchMedia'>
  ) {
    super()
    this.store = store
    this.tour = tour
    this.target = target
    this.camera = camera
    this.room = room
    this.word = word
    this.mask = mask
    this.view = view
    this.ticker = ticker
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  }

  mount(): void {
    this.watch(
      () => this.store.status === MASK_STATUS.loading,
      (isLoading) => {
        // Уже выбрана следующая: круг доходит быстрее, но не прыгает
        if (isLoading && this.motion?.kind === 'swap') this.motion.rate = WAVE_HURRY
      }
    )
    this.watch(
      () => this.store.shown === null,
      (isCleared) => {
        if (isCleared) this.finish()
      }
    )
    this.watch(
      () => this.suggested,
      () => this.follow()
    )
  }

  /** Размер канваса в CSS-пикселях. Круг рассчитан на прежний, поэтому волна сразу заканчивается. */
  resize(width: number, height: number): void {
    this.size = { width, height }
    this.finish()
  }

  /** Ждёт, пока круг уйдёт с экрана: две волны разом не идут. Отмена ожидание заканчивает. */
  async settle(signal: AbortSignal): Promise<void> {
    if (!this.isOpen || signal.aborted) return
    await new Promise<void>((resolve) => {
      const stop = () => {
        this.waiting.delete(stop)
        signal.removeEventListener('abort', stop)
        resolve()
      }
      this.waiting.add(stop)
      signal.addEventListener('abort', stop)
    })
  }

  /**
   * Надевает готовую маску и забирает её себе. От показанной маски к выбранной посетителем идёт волна; первая маска,
   * предпросмотр и `prefers-reduced-motion` обходятся без неё. Маску не удалось посадить — на сцене всё остаётся как было.
   */
  wear(model: Object3D, fit: FitCorrection): void {
    const { shown, shownId, selectedId, showroom } = this.store
    if (!shown || !showroom || shownId === null || selectedId === null || this.reducedMotion.matches) {
      this.mask.setModel(model, fit)
      this.finish()
      return
    }

    this.finish()
    this.mask.swapModel(model, fit)
    this.room.keepPrevious()
    this.word.keepPrevious()
    this.start({
      kind: 'swap',
      from: shown.roomColor,
      to: showroom.roomColor,
      share: 0,
      rate: 1,
      isDrawn: false,
    })
    this.show(0)
  }

  /** Сразу заканчивает волну: на сцене одна маска и один цвет. */
  finish(): void {
    const { motion } = this
    if (motion?.kind === 'swap') {
      this.stop()
      this.mask.dropPrevious()
      this.word.dropPrevious()
      this.clear()
    } else if (motion?.sides) {
      this.closePeek(motion)
      motion.time = -PEEK.pause
    }
  }

  override destroy(): void {
    super.destroy()
    this.finish()
    this.stop()
  }

  /** Круг на экране: сцена поделена на две. */
  private get isOpen(): boolean {
    return this.motion !== null && (this.motion.kind === 'swap' || this.motion.sides !== null)
  }

  private start(motion: Swap | Peek): void {
    this.motion = motion
    this.stopFrames = this.ticker.add(this.update, motion.kind === 'peek' ? PEEK_PAUSE_FRAMES : {})
  }

  private stop(): void {
    this.motion = null
    this.stopFrames?.()
    this.stopFrames = null
  }

  /** Соседняя комната, которую тур просит приоткрыть. Пока грузится другая маска, подсказка уже не нужна. */
  private get suggested(): MaskLook | null {
    return this.store.status === MASK_STATUS.ready ? this.tour.peek : null
  }

  /** Начинает показ для тура или уступает посетителю. Смена маски главнее: показ ждёт её конца. */
  private follow(): void {
    const { motion, suggested: look } = this
    if (motion?.kind === 'swap') return
    if (motion?.sides) {
      motion.closing ??= { share: peekShare(motion.time), time: 0 }
      return
    }
    this.stop()
    if (look && !this.reducedMotion.matches) {
      this.start({ kind: 'peek', look, time: -PEEK.delay, sides: null, closing: null })
    }
  }

  private readonly update = (delta: number): void => {
    const { motion } = this
    if (!motion) return
    if (this.reducedMotion.matches) {
      this.finish()
      this.stop()
    } else if (motion.kind === 'swap') this.stepSwap(motion, delta)
    else this.stepPeek(motion, delta)
  }

  private stepSwap(swap: Swap, delta: number): void {
    // Первый кадр готовит шейдеры и текстуры новой маски и бывает долгим: круг начинается после него
    if (swap.isDrawn) swap.share += (delta * swap.rate) / WAVE_TIME
    swap.isDrawn = true
    if (swap.share < 1) this.show(waveShare(swap.share))
    else {
      this.finish()
      this.follow()
    }
  }

  private stepPeek(peek: Peek, delta: number): void {
    if (peek.closing) {
      peek.closing.time += delta
      const left = 1 - peek.closing.time / PEEK.close
      if (left > 0) {
        this.show(peek.closing.share * left)
        return
      }
      this.closePeek(peek)
      this.stop()
      // Пока круг закрывался, тур мог позвать снова
      this.follow()
      return
    }

    peek.time += delta
    if (peek.time >= PEEK.time) {
      this.closePeek(peek)
      peek.time = -PEEK.pause
    } else if (peek.time >= 0) {
      if (!peek.sides) this.openPeek(peek)
      this.show(peekShare(peek.time))
    }
  }

  /**
   * Открывает комнату соседней маски. Самой маски в ней нет: ради подсказки её не загружают, поэтому на лице остаётся
   * прежняя, а меняются цвет и название.
   */
  private openPeek(peek: Peek): void {
    const { shown } = this.store
    if (!shown) return
    peek.sides = { from: shown.roomColor, to: peek.look.roomColor }
    this.room.keepPrevious()
    this.word.keepPrevious(peek.look.title)
    this.room.tint(peek.sides.to)
    this.ticker.add(this.update)
  }

  private closePeek(peek: Peek): void {
    if (!peek.sides) return
    // Маску могли уже убрать со сцены
    this.room.tint(this.store.shown?.roomColor ?? NEUTRAL_ROOM_COLOR)
    this.word.restorePrevious()
    peek.sides = null
    this.ticker.add(this.update, PEEK_PAUSE_FRAMES)
    this.clear()
  }

  /** Рисует круг: `share` — доля радиуса, при котором он закрывает весь экран. */
  private show(share: number): void {
    const { motion, size } = this
    const sides = motion?.kind === 'swap' ? motion : motion?.sides
    if (!sides) return

    const { face, zoom } = this.camera.view
    const radius = share > 0 ? reachOf(face, size) * share : WAVE_CLOSED
    this.view.setCircle(face, radius, size)
    // Две маски в кадре лишь на время волны: по таким кадрам ступень качества не выбирают
    if (motion?.kind === 'swap') this.ticker.renew()
    this.mask.passShadow(radius > WAVE_FACE * faceScale({ ...size, insets: this.target.insets }, zoom))
    this.store.setWave({ x: face.x, y: face.y, radius: Math.max(0, radius), from: sides.from, to: sides.to })
  }

  private clear(): void {
    this.view.clear()
    this.store.setWave(null)
    this.ticker.invalidate()
    for (const stop of [...this.waiting]) stop()
  }
}
