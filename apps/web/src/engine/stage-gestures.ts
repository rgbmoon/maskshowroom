import { inject, injectable } from 'inversify'

import { TOKENS } from '#src/tokens'

import { DOUBLE_TAP, PINCH_SPREAD_MIN, RELEASE_WINDOW, TAP } from './constants'
import type { GestureHandlers, GesturePoint, GestureWindow, StagePointer, TrackpadPinchEvent } from './types'
import { distanceBetween, wheelFactor } from './utils'

/**
 * Жесты на сцене: перетаскивание, щипок, колесо и двойное нажатие. Слушает только хост канваса, указатель захватывает,
 * поэтому жест не обрывается за краем сцены. Третий палец и правая кнопка ничего не значат. Только за курсором следит над
 * всей страницей.
 */
@injectable()
export class StageGestures {
  private readonly element: HTMLElement
  private readonly window: GestureWindow
  private listening: AbortController | null = null
  private handlers: GestureHandlers | null = null
  /** Указатели на сцене, не больше двух: где каждый был в последний раз. */
  private readonly pointers = new Map<number, GesturePoint>()
  /** Сцену держит мышь, а не палец. */
  private isMouse = false
  /** Недавний путь единственного пальца. */
  private trail: GesturePoint[] = []
  /** Где палец лёг, пока это ещё может быть нажатием. */
  private press: GesturePoint | null = null
  private lastTap: GesturePoint | null = null
  /** До этого времени отпускание инерции не даёт: после щипка пальцы уходят не одновременно. */
  private throwAfter = 0
  /** Последний масштаб щипка на трекпаде в Safari; `null` — такого жеста сейчас нет. */
  private trackpadScale: number | null = null
  private watching: AbortController | null = null
  private onPointer: ((pointer: StagePointer) => void) | null = null
  /** Курсор над страницей; `null` — мышь ушла или её нет. */
  private cursor: Pick<GesturePoint, 'x' | 'y'> | null = null

  constructor(@inject(TOKENS.stageElement) element: HTMLElement, @inject(TOKENS.window) window: GestureWindow) {
    this.element = element
    this.window = window
  }

  /** Сцену держат пальцем или кнопкой мыши. */
  get isHeld(): boolean {
    return this.pointers.size > 0
  }

  start(handlers: GestureHandlers): void {
    this.stop()
    this.handlers = handlers
    this.listening = new AbortController()
    const { signal } = this.listening

    this.element.addEventListener('pointerdown', this.onDown, { signal })
    this.element.addEventListener('pointermove', this.onMove, { signal })
    this.element.addEventListener('pointerup', this.onUp, { signal })
    this.element.addEventListener('pointercancel', this.onLost, { signal })
    this.element.addEventListener('lostpointercapture', this.onLost, { signal })
    // Иначе браузер масштабировал бы страницу
    this.element.addEventListener('wheel', this.onWheel, { signal, passive: false })
    // Safari на Mac присылает щипок на трекпаде не колесом, а своими событиями
    this.element.addEventListener('gesturestart', this.onTrackpadStart, { signal, passive: false })
    this.element.addEventListener('gesturechange', this.onTrackpadChange, { signal, passive: false })
    this.element.addEventListener('gestureend', this.onTrackpadEnd, { signal, passive: false })
    this.element.addEventListener('selectstart', preventDefault, { signal })
    this.element.addEventListener('contextmenu', this.onContextMenu, { signal })
    this.window.addEventListener('blur', this.onBlur, { signal })
  }

  /** Снимает слушатели и забывает начатый жест. */
  stop(): void {
    this.listening?.abort()
    this.listening = null
    this.finishTrackpad()
    this.handlers = null
    this.pointers.clear()
    this.reportPointer()
    this.press = null
    this.lastTap = null
  }

  /** Сообщает, куда показывает посетитель, при каждом изменении. Наблюдатель один, снимает его возвращённая функция. */
  watchPointer(onPointer: (pointer: StagePointer) => void): () => void {
    this.watching?.abort()
    const watching = new AbortController()
    const { signal } = watching
    this.watching = watching
    this.onPointer = onPointer
    this.window.addEventListener('pointermove', this.onCursorMove, { signal })
    this.window.addEventListener('pointerout', this.onCursorOut, { signal })
    return () => {
      watching.abort()
      if (this.watching === watching) this.onPointer = null
    }
  }

  private readonly onCursorMove = ({ pointerType, clientX, clientY }: PointerEvent): void => {
    if (pointerType !== 'mouse') return
    this.cursor = { x: clientX, y: clientY }
    this.reportPointer()
  }

  /** Без `relatedTarget` курсор ушёл не на соседний элемент, а со страницы. */
  private readonly onCursorOut = ({ pointerType, relatedTarget }: PointerEvent): void => {
    if (pointerType !== 'mouse' || relatedTarget) return
    this.cursor = null
    this.reportPointer()
  }

  private reportPointer(): void {
    if (!this.onPointer) return
    const [finger] = this.pointers.values()
    const isHeld = finger !== undefined
    const isTouch = isHeld && !this.isMouse
    // Два пальца заняты масштабом и никуда не показывают
    const place = isTouch ? (this.pointers.size === 1 ? finger : null) : this.cursor
    const { left, top } = this.element.getBoundingClientRect()
    this.onPointer({ point: place && { x: place.x - left, y: place.y - top }, isTouch, isHeld })
  }

  private readonly onDown = (event: PointerEvent): void => {
    this.finishTrackpad()
    if (event.button !== 0 || this.pointers.size === 2 || this.pointers.has(event.pointerId)) return

    this.element.setPointerCapture(event.pointerId)
    const point = pointOf(event)
    this.pointers.set(event.pointerId, point)
    this.isMouse = event.pointerType === 'mouse'
    this.reportPointer()
    if (this.pointers.size === 2) {
      this.press = null
      return
    }

    this.press = point
    this.trail = [point]
    this.throwAfter = 0
    this.handlers?.onGrab()
  }

  private readonly onMove = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return
    // Кнопку отпустили, а `pointerup` не пришёл: его забрало контекстное меню или держат другую кнопку
    if ((event.buttons & 1) === 0) this.release(event.pointerId)
    else this.follow(event)
  }

  private readonly onUp = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return
    this.follow(event)
    this.release(event.pointerId, event.timeStamp)
  }

  private readonly onLost = (event: PointerEvent): void => {
    // Канвас внутри хоста теряет свой захват, когда указатель захватывает хост
    if (event.type === 'lostpointercapture' && event.target !== this.element) return
    this.release(event.pointerId)
  }

  private readonly onBlur = (): void => {
    this.finishTrackpad()
    for (const id of [...this.pointers.keys()]) this.release(id)
  }

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    this.handlers?.onWheel(wheelFactor(event))
  }

  /** На iOS эти события дублируют касания, а щипок там уже посчитан по пальцам. */
  private readonly onTrackpadStart = (event: TrackpadPinchEvent): void => {
    event.preventDefault()
    this.finishTrackpad()
    if (this.pointers.size === 0) this.trackpadScale = isScale(event.scale) ? event.scale : 1
  }

  private readonly onTrackpadChange = (event: TrackpadPinchEvent): void => {
    event.preventDefault()
    if (this.trackpadScale === null || !isScale(event.scale)) return

    const factor = event.scale / this.trackpadScale
    this.trackpadScale = event.scale
    this.handlers?.onPinch(factor)
  }

  private readonly onTrackpadEnd = (event: TrackpadPinchEvent): void => {
    event.preventDefault()
    this.finishTrackpad()
  }

  private finishTrackpad(): void {
    if (this.trackpadScale === null) return
    this.trackpadScale = null
    this.handlers?.onPinchEnd()
  }

  /** Долгое касание: меню оборвало бы жест. */
  private readonly onContextMenu = (event: MouseEvent): void => {
    if (this.pointers.size > 0 && (event as PointerEvent).pointerType !== 'mouse') event.preventDefault()
  }

  private follow(event: PointerEvent): void {
    const last = this.pointers.get(event.pointerId)
    const point = pointOf(event)
    if (!last || (point.x === last.x && point.y === last.y)) return

    const spread = this.spread()
    this.pointers.set(event.pointerId, point)
    // О мыши сообщит само окно
    if (!this.isMouse) this.reportPointer()
    if (this.pointers.size === 2) {
      this.handlers?.onPinch(this.spread() / spread)
      return
    }

    this.trail = [...this.trail.filter(({ time }) => point.time - time <= RELEASE_WINDOW), point]
    if (this.press && distanceBetween(this.press, point) >= TAP.distance) this.press = null
    this.handlers?.onDrag(point.x - last.x, point.y - last.y)
  }

  /** Убирает указатель. Без `time` жест оборван: ни инерции, ни нажатия. */
  private release(id: number, time: number | null = null): void {
    const point = this.pointers.get(id)
    if (!point) return
    this.pointers.delete(id)
    this.reportPointer()

    const [left] = this.pointers.values()
    if (left) {
      // Остался один палец: поворот продолжается с того места, где он лежит
      this.trail = [left]
      this.throwAfter = (time ?? left.time) + RELEASE_WINDOW
      this.handlers?.onPinchEnd()
      return
    }

    const tap = this.press && time !== null && time - this.press.time < TAP.duration ? this.press : null
    this.press = null
    this.handlers?.onRelease(tap || time === null ? 0 : this.speedAt(time))
    this.countTap(tap, time)
  }

  private countTap(tap: GesturePoint | null, time: number | null): void {
    const previous = this.lastTap
    this.lastTap = tap && time !== null ? { ...tap, time } : null
    if (!tap || !previous) return
    if (tap.time - previous.time > DOUBLE_TAP.pause || distanceBetween(tap, previous) > DOUBLE_TAP.distance) return

    this.lastTap = null
    this.handlers?.onDoubleTap()
  }

  /** Скорость вправо по последнему отрезку пути, пиксели в секунду. */
  private speedAt(time: number): number {
    const [first] = this.trail
    const last = this.trail[this.trail.length - 1]
    if (time < this.throwAfter || time - last.time > RELEASE_WINDOW || last.time <= first.time) return 0
    return ((last.x - first.x) / (last.time - first.time)) * 1000
  }

  /** Расстояние между двумя пальцами. */
  private spread(): number {
    const [a, b] = this.pointers.values()
    return a && b ? Math.max(PINCH_SPREAD_MIN, distanceBetween(a, b)) : PINCH_SPREAD_MIN
  }
}

const pointOf = ({ clientX, clientY, timeStamp }: PointerEvent): GesturePoint => ({
  x: clientX,
  y: clientY,
  time: timeStamp,
})

const isScale = (scale: number): boolean => Number.isFinite(scale) && scale > 0

const preventDefault = (event: Event): void => event.preventDefault()
