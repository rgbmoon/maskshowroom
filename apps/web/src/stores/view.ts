import { injectable } from 'inversify'
import { action, computed, makeObservable, observable } from 'mobx'

import {
  MASK_TURN,
  NO_INSETS,
  PLAN_ZOOM,
  TILT_MAX,
  TILT_MIN,
  VIEW_PLAN,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
} from './view-constants'
import type { Insets, ViewPlan } from './view-constants'

const FULL_TURN = 2 * Math.PI

/**
 * Куда смотрит посетитель. Здесь цели вида, а не то, что на экране: контроллер камеры ведёт к ним сцену. Углы — радианы,
 * масштаб — -1 на общем плане, 0 на близком, 1 на крупном и 2 на пределе.
 */
@injectable()
export class ViewStore {
  /** Поворот вокруг вертикали: растёт, когда лицо уходит вправо. Полные обороты не отбрасываются. */
  @observable turn: number = MASK_TURN
  /** Наклон: положительный — смотрим сверху. */
  @observable tilt = 0
  @observable zoom: number = PLAN_ZOOM.close
  @observable.struct insets: Insets = NO_INSETS

  /** Ниже камере на этом масштабе мешает пол. */
  @observable private tiltMin: number = TILT_MIN

  constructor() {
    makeObservable(this)
  }

  /** Ближайший план к текущему масштабу. */
  @computed
  get plan(): ViewPlan {
    if (this.zoom < (PLAN_ZOOM.full + PLAN_ZOOM.close) / 2) return VIEW_PLAN.full
    return this.zoom < (PLAN_ZOOM.close + PLAN_ZOOM.detail) / 2 ? VIEW_PLAN.close : VIEW_PLAN.detail
  }

  @computed
  get canZoomIn(): boolean {
    return this.zoom < ZOOM_MAX
  }

  @computed
  get canZoomOut(): boolean {
    return this.zoom > ZOOM_MIN
  }

  /** Масштаб между общим и близким планом: оставаться там нельзя. */
  @computed
  get isBetweenPlans(): boolean {
    return this.zoom > PLAN_ZOOM.full && this.zoom < PLAN_ZOOM.close
  }

  /** Поворачивает на угол от текущей цели. */
  @action
  turnBy(angle: number): void {
    this.turn += angle
  }

  @action
  turnTo(angle: number): void {
    this.turn = angle
  }

  /** Наклоняет на угол, но не дальше пределов. */
  @action
  tiltBy(angle: number): void {
    this.tilt = clamp(Math.max(this.tilt, this.tiltMin) + angle, this.tiltMin, TILT_MAX)
  }

  /** На шаг ближе; с общего плана — сразу к близкому. */
  @action
  zoomIn(): void {
    this.zoom = this.zoom < PLAN_ZOOM.close ? PLAN_ZOOM.close : Math.min(ZOOM_MAX, this.zoom + ZOOM_STEP)
  }

  /** На шаг дальше: сначала до близкого плана, с него — сразу к общему. */
  @action
  zoomOut(): void {
    this.zoom = this.zoom > PLAN_ZOOM.close ? Math.max(PLAN_ZOOM.close, this.zoom - ZOOM_STEP) : PLAN_ZOOM.full
  }

  /** Ставит любой масштаб в пределах. */
  @action
  zoomTo(zoom: number): void {
    this.zoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX)
  }

  @action
  showPlan(plan: ViewPlan): void {
    this.zoom = PLAN_ZOOM[plan]
  }

  /** Возвращает стартовый вид; поворот — ближайшим путём. */
  @action
  reset(): void {
    this.turn = MASK_TURN + Math.round((this.turn - MASK_TURN) / FULL_TURN) * FULL_TURN
    this.tilt = 0
    this.zoom = PLAN_ZOOM.close
  }

  /** Сообщает, какие полосы экрана занял интерфейс: кадр строится в оставшейся зоне. */
  @action
  setInsets(insets: Insets): void {
    this.insets = insets
  }

  /** Контроллер камеры сообщает, до какого наклона можно опуститься на этом масштабе. */
  @action
  reportTiltMin(angle: number): void {
    this.tiltMin = Math.max(TILT_MIN, angle)
  }
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
