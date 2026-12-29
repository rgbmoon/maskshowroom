import { inject, injectable } from 'inversify'

import { LiveController } from '#src/engine/live-controller'
import type { Ticker } from '#src/engine/ticker'
import type { ReflectionSource } from '#src/engine/types'
import type { MaskStore } from '#src/stores/mask'
import { TOKENS } from '#src/tokens'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import { createPalette } from '#src/utils/palette'
import type { LightView } from '#src/views/light'
import type { MaskView } from '#src/views/mask'
import type { RoomView } from '#src/views/room'

/** Красит комнату, свет и отражения под маску на экране, а не под выбранную: пока новая грузится, цвет прежний. */
@injectable()
export class RoomController extends LiveController {
  private readonly store: Pick<MaskStore, 'shown'>
  private readonly room: RoomView
  private readonly light: LightView
  private readonly mask: MaskView
  private readonly ticker: Pick<Ticker, 'invalidate'>
  private reflections: ReflectionSource | null = null

  constructor(
    @inject(TOKENS.maskStore) store: Pick<MaskStore, 'shown'>,
    @inject(TOKENS.roomView) room: RoomView,
    @inject(TOKENS.lightView) light: LightView,
    @inject(TOKENS.maskView) mask: MaskView,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'invalidate'>
  ) {
    super()
    this.store = store
    this.room = room
    this.light = light
    this.mask = mask
    this.ticker = ticker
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

  override destroy(): void {
    super.destroy()
    this.mask.setReflections(null)
    this.room.destroy()
    this.light.destroy()
  }

  private paint(color: string): void {
    const { wall, ambient, surroundings } = createPalette(color)
    this.room.setColor(wall)
    this.light.setTones(ambient, surroundings)
    this.restore()
    this.ticker.invalidate()
  }
}
