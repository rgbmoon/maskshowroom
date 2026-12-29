import { inject, injectable, optional } from 'inversify'

import { TOKENS } from '#src/tokens'

import { PIXEL_RATIO_MAX } from './constants'
import type { GlbLoader } from './glb-loader'
import { Quality } from './quality'
import type { StageGestures } from './stage-gestures'
import type { Ticker } from './ticker'
import type { AdjustableCanvas, FrameInfo, QualityRehearsal, QualityStep, ShadowLamp } from './types'

/**
 * Держит сцену на ступени качества, которую выбрал судья: меняет плотность канваса, тень, потолок частоты и покой. Каждый
 * кадр сцены рисуется через него.
 */
@injectable()
export class StageQuality {
  private readonly ticker: Pick<Ticker, 'setLimits'>
  private readonly gestures: Pick<StageGestures, 'isHeld'>
  private readonly lamp: ShadowLamp
  private readonly loader: Pick<GlbLoader, 'isLoading'>
  private readonly clock: Pick<Performance, 'now'>
  private readonly rehearsal: QualityRehearsal | null
  private readonly judge = new Quality(PIXEL_RATIO_MAX)
  private canvas: AdjustableCanvas | null = null
  private applied: QualityStep | null = null
  private isTuned = false
  private lastFrameAt = 0
  /** Сколько снимков ещё не готово. */
  private shots = 0
  /** Сколько кадров подряд тень прежняя; `Infinity` — в карте тени чужое или ничего. */
  private staleShadows = Infinity

  constructor(
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'setLimits'>,
    @inject(TOKENS.stageGestures) gestures: Pick<StageGestures, 'isHeld'>,
    @inject(TOKENS.lightView) lamp: ShadowLamp,
    @inject(TOKENS.glbLoader) loader: Pick<GlbLoader, 'isLoading'>,
    @inject(TOKENS.window) window: { readonly performance: Pick<Performance, 'now'> },
    @inject(TOKENS.qualityRehearsal) @optional() rehearsal: QualityRehearsal | null = null
  ) {
    this.ticker = ticker
    this.gestures = gestures
    this.lamp = lamp
    this.loader = loader
    this.clock = window.performance
    this.rehearsal = rehearsal
  }

  start(canvas: AdjustableCanvas): void {
    this.canvas = canvas
  }

  stop(): void {
    this.canvas = null
    this.applied = null
  }

  /** Канвас сменил размер или плотность экрана и сразу рисуется заново. */
  resize(pixelRatio: number): void {
    this.judge.setPixelRatio(pixelRatio)
    if (this.pinned !== null) this.judge.stand(this.pinned)
    this.refresh()
    this.apply()
    this.draw(false)
  }

  /** Всё, что было на видеокарте, пропало или занято другим: следующий кадр рисует тень заново и о скорости не говорит. */
  refresh(): void {
    this.staleShadows = Infinity
    this.judge.interrupt()
  }

  /** Рисует кадр тикера. Первый кадр с маской сначала находит свою ступень: на экран он попадает уже на ней. */
  render(frame: FrameInfo): void {
    const time = this.clock.now()
    const duration = time - this.lastFrameAt
    this.lastFrameAt = time

    if (this.pinned !== null) this.judge.interrupt()
    else if (frame.isRenewed && !this.isTuned) this.tune()
    else if (!frame.isConsecutive || frame.isRenewed || this.loader.isLoading || this.shots > 0) this.judge.interrupt()
    else {
      const { isHeld } = this.gestures
      this.judge.frame({ time, duration, isHeld, fps: frame.fps, isMoving: frame.isMoving })
    }
    this.apply()
    this.draw(frame.hasNext)
    this.rehearsal?.report(this.judge.step)
  }

  /** Снимок рисует тот же рендерер, поэтому кадры рядом с ним идут дольше, а карта тени остаётся занята его тенью. */
  async whileShooting<T>(shoot: () => Promise<T>): Promise<T> {
    this.shots += 1
    try {
      const shot = shoot()
      this.staleShadows = Infinity
      return await shot
    } finally {
      this.shots -= 1
      // Снимок мог успеть между двумя кадрами
      this.judge.interrupt()
    }
  }

  /** Ступень, закреплённая для проверки. */
  private get pinned(): number | null {
    return this.rehearsal?.level ?? null
  }

  private tune(): void {
    this.isTuned = true
    const now = () => this.clock.now()
    this.judge.tune(() => {
      const startedAt = now()
      this.apply()
      this.draw(true)
      this.canvas?.finish()
      return now() - startedAt
    }, now)
  }

  private apply(): void {
    const { step } = this.judge
    if (step === this.applied) return

    this.applied = step
    this.canvas?.setPixelRatio(step.pixelRatio)
    this.lamp.setShadowShare(step.shadowShare)
    this.ticker.setLimits({
      // Под пальцем потолка нет: сцена идёт за ним кадр в кадр
      fps: () => (this.gestures.isHeld ? Infinity : step.fps),
      isIdleAllowed: step.isIdleAllowed,
    })
    this.staleShadows = Infinity
  }

  /** Последний кадр всегда со свежей тенью: дальше сцена стоит, и отставшая тень осталась бы на экране. */
  private draw(hasNext: boolean): void {
    if (!this.canvas) return
    const startedAt = this.clock.now()
    const hasFreshShadow = !hasNext || this.staleShadows + 1 >= this.judge.step.shadowEvery
    this.staleShadows = hasFreshShadow ? 0 : this.staleShadows + 1
    this.canvas.draw(hasFreshShadow)
    const { pixelRatio, shadowShare } = this.judge.step
    const { triangles } = this.canvas
    this.rehearsal?.holdFrame({ pixelRatio, shadowShare: hasFreshShadow ? shadowShare : 0, triangles }, startedAt)
  }
}
