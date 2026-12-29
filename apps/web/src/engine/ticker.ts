import { inject, injectable } from 'inversify'

import { TOKENS } from '#src/tokens'

import { FRAME_DELTA_MAX, FRAME_GAP_MAX } from './constants'
import type { FrameUpdate, TickerWindow } from './types'

/** Кадры сцены: идут, пока есть анимация или запрошена перерисовка. На скрытой вкладке стоят. */
@injectable()
export class Ticker {
  private readonly window: TickerWindow
  private readonly updates = new Set<FrameUpdate>()
  private render: (() => void) | null = null
  private frame: number | null = null
  private lastTime: number | null = null
  private wasAnimating = false
  private dirty = false

  constructor(@inject(TOKENS.window) window: TickerWindow) {
    this.window = window
  }

  /** Начинает выдавать кадры: `render` вызывается после всех шагов анимации. */
  start(render: () => void): void {
    this.stop()
    this.render = render
    this.window.document.addEventListener('visibilitychange', this.onVisibilityChange)
    this.invalidate()
  }

  stop(): void {
    this.window.document.removeEventListener('visibilitychange', this.onVisibilityChange)
    this.cancel()
    this.render = null
  }

  /** Просит один кадр: сцена изменилась. Просьбы до ближайшего кадра складываются в одну. */
  invalidate(): void {
    this.dirty = true
    this.schedule()
  }

  /** Добавляет анимацию: кадры идут подряд, пока её не снимет возвращённая функция. */
  add(update: FrameUpdate): () => void {
    this.updates.add(update)
    this.schedule()
    return () => {
      this.updates.delete(update)
    }
  }

  private schedule(): void {
    if (this.frame !== null || !this.render || this.window.document.hidden) return
    this.frame = this.window.requestAnimationFrame(this.onFrame)
  }

  private cancel(): void {
    if (this.frame !== null) this.window.cancelAnimationFrame(this.frame)
    this.frame = null
    this.lastTime = null
    this.wasAnimating = false
  }

  private readonly onFrame = (time: number): void => {
    const delta = this.deltaAt(time)

    try {
      for (const update of this.updates) update(delta)
    } finally {
      // Не раньше: просьбу о кадре из шага анимации выполнит этот же кадр
      this.frame = null
    }

    this.dirty = false
    this.render?.()

    this.lastTime = time
    this.wasAnimating = this.updates.size > 0
    if (this.wasAnimating) this.schedule()
  }

  /** Анимация, начатая сразу после другого кадра, идёт с него: движение за пальцем переходит в инерцию без остановки. */
  private deltaAt(time: number): number {
    const gap = this.lastTime === null ? Infinity : (time - this.lastTime) / 1000
    return this.wasAnimating || gap <= FRAME_GAP_MAX ? Math.min(gap, FRAME_DELTA_MAX) : 0
  }

  private readonly onVisibilityChange = (): void => {
    if (this.window.document.hidden) this.cancel()
    else if (this.dirty || this.updates.size > 0) this.schedule()
  }
}
