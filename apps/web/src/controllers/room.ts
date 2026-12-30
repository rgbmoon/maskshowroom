import { inject, injectable } from 'inversify'

import { LiveController } from '#src/engine/live-controller'
import type { Ticker } from '#src/engine/ticker'
import type { ReflectionSource } from '#src/engine/types'
import type { MaskStore } from '#src/stores/mask'
import { TOKENS } from '#src/tokens'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import { createPalette } from '#src/utils/palette'
import type { FigureView } from '#src/views/figure'
import type { LightView } from '#src/views/light'
import type { MaskView } from '#src/views/mask'
import type { RoomView } from '#src/views/room'
import type { WaveView } from '#src/views/wave'
import type { WordView } from '#src/views/word'

/**
 * Красит комнату, название на стене, свет и отражения под маску на экране, а не под выбранную: пока новая грузится, цвет
 * прежний.
 */
@injectable()
export class RoomController extends LiveController {
  private readonly store: Pick<MaskStore, 'shown'>
  private readonly room: RoomView
  private readonly light: LightView
  private readonly mask: MaskView
  private readonly ticker: Pick<Ticker, 'invalidate'>
  private readonly figure: FigureView
  private readonly word: WordView
  private readonly wave: WaveView
  private reflections: ReflectionSource | null = null
  private color: string = NEUTRAL_ROOM_COLOR

  constructor(
    @inject(TOKENS.maskStore) store: Pick<MaskStore, 'shown'>,
    @inject(TOKENS.roomView) room: RoomView,
    @inject(TOKENS.lightView) light: LightView,
    @inject(TOKENS.maskView) mask: MaskView,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'invalidate'>,
    @inject(TOKENS.figureView) figure: FigureView,
    @inject(TOKENS.wordView) word: WordView,
    @inject(TOKENS.waveView) wave: WaveView
  ) {
    super()
    this.store = store
    this.room = room
    this.light = light
    this.mask = mask
    this.ticker = ticker
    this.figure = figure
    this.word = word
    this.wave = wave
  }

  mount(reflections: ReflectionSource): void {
    this.reflections = reflections
    this.watch(
      () => this.store.shown?.roomColor ?? NEUTRAL_ROOM_COLOR,
      (color) => this.paint(color)
    )
  }

  /** Снимает отражения заново: вместе с контекстом WebGL пропадает и готовая карта. */
  restore(): void {
    if (this.reflections) this.mask.setReflections(this.reflections.bake(this.light.surroundings))
  }

  /** Начинается волна: снаружи круга остаются нынешние цвета, следующие красят только внутри. */
  keepPrevious(): void {
    this.room.keepPrevious()
    this.figure.keepPrevious()
    this.wave.setPreviousAmbient(createPalette(this.color).ambient)
  }

  /** Примеряет цвет другой комнаты. Отражения остаются прежними: маска на лице та же. */
  tint(color: string): void {
    const { surroundings } = createPalette(this.store.shown?.roomColor ?? NEUTRAL_ROOM_COLOR)
    this.apply(color, surroundings)
    // При смене маски одежду красит контроллер фигуры
    this.figure.setColor(createPalette(color).figure)
    this.ticker.invalidate()
  }

  override destroy(): void {
    super.destroy()
    this.mask.setReflections(null)
    this.room.destroy()
    this.light.destroy()
  }

  private paint(color: string): void {
    this.apply(color, createPalette(color).surroundings)
    this.restore()
    this.ticker.invalidate()
  }

  private apply(color: string, surroundings: string): void {
    const { wall, word, ambient } = createPalette(color)
    this.color = color
    this.room.setColor(wall)
    this.word.setColor(word)
    this.light.setTones(ambient, surroundings)
  }
}
