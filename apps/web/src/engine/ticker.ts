import { inject, injectable } from 'inversify'

import { TOKENS } from '#src/tokens'

import { FRAME_DELTA_MAX, FRAME_EARLY, FRAME_GAP_MAX } from './constants'
import type { FrameInfo, FrameLimits, FrameOptions, FrameUpdate, TickerWindow } from './types'

/**
 * Кадры сцены: идут, пока есть анимация или запрошена перерисовка, и не чаще, чем нужно самой требовательной анимации.
 * На скрытой вкладке стоят.
 */
@injectable()
export class Ticker {
  private readonly window: TickerWindow
  private readonly updates = new Map<FrameUpdate, FrameOptions>()
  private render: ((frame: FrameInfo) => void) | null = null
  private limits: FrameLimits = { fps: () => Infinity, isIdleAllowed: true }
  private frame: number | null = null
  private lastTime: number | null = null
  private wasAnimating = false
  /** Частота, которую просили после прошлого кадра. */
  private lastFps = Infinity
  private dirty = false
  private isRenewed = false

  constructor(@inject(TOKENS.window) window: TickerWindow) {
    this.window = window
  }

  /** Начинает выдавать кадры: `render` вызывается после всех шагов анимации. */
  start(render: (frame: FrameInfo) => void): void {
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

  /** То же, что `invalidate`, но на сцене новое содержимое, и кадр будет дороже обычного. */
  renew(): void {
    this.isRenewed = true
    this.invalidate()
  }

  setLimits(limits: FrameLimits): void {
    this.limits = limits
  }

  /** Можно ли двигать сцену, когда посетитель ничего не делает. */
  get isIdleAllowed(): boolean {
    return this.limits.isIdleAllowed
  }

  /**
   * Добавляет анимацию: кадры идут, пока её не снимет возвращённая функция. Повторный вызов с той же функцией меняет
   * `options`. Кадр, который выдан ради другой анимации или `invalidate`, шагает все.
   */
  add(update: FrameUpdate, options: FrameOptions = {}): () => void {
    this.updates.set(update, options)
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
    if (!this.isDue(time)) {
      this.frame = null
      this.schedule()
      return
    }
    const gap = this.gapAt(time)
    const isConsecutive = this.wasAnimating
    // Частота могла смениться посреди промежутка: в нём была и та и другая
    const fps = Math.min(this.lastFps, this.fps)
    const { isMoving } = this

    try {
      this.step(gap, false)
      this.step(gap, true)
    } finally {
      // Не раньше: просьбу о кадре из шага анимации выполнит этот же кадр
      this.frame = null
    }

    this.dirty = false
    const { isRenewed } = this
    this.isRenewed = false
    const hasNext = this.updates.size > 0
    this.render?.({ isConsecutive, fps, isMoving, hasNext, isRenewed })

    this.lastTime = time
    this.lastFps = this.fps
    this.wasAnimating = hasNext
    if (this.wasAnimating) this.schedule()
  }

  private step(gap: number, isLast: boolean): void {
    for (const [update, options] of this.updates) {
      if ((options.isLast ?? false) === isLast) update(Math.min(gap, options.deltaMax ?? FRAME_DELTA_MAX))
    }
  }

  /** Пора ли рисовать: редкие кадры ждут своего срока, а запрошенный через `invalidate` — нет. */
  private isDue(time: number): boolean {
    if (this.dirty || !this.wasAnimating || this.lastTime === null) return true
    return time - this.lastTime >= 1000 / this.fps - FRAME_EARLY
  }

  /** Сколько кадров в секунду нужно всем анимациям вместе, но не выше потолка. Без анимаций ждать нечего. */
  private get fps(): number {
    if (this.updates.size === 0) return Infinity
    const wanted = Math.max(...[...this.updates.values()].map(({ fps = Infinity }) => fps))
    return Math.min(wanted, this.limits.fps())
  }

  private get isMoving(): boolean {
    return [...this.updates.values()].some(({ fps }) => fps === undefined)
  }

  /**
   * Секунды с прошлого кадра. Анимация, начатая сразу после другого кадра, идёт с него: движение за пальцем переходит в
   * инерцию без остановки.
   */
  private gapAt(time: number): number {
    const gap = this.lastTime === null ? Infinity : (time - this.lastTime) / 1000
    return this.wasAnimating || gap <= FRAME_GAP_MAX ? gap : 0
  }

  private readonly onVisibilityChange = (): void => {
    if (this.window.document.hidden) this.cancel()
    else if (this.dirty || this.updates.size > 0) this.schedule()
  }
}
