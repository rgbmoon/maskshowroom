import { inject, injectable } from 'inversify'
import { Group, PerspectiveCamera } from 'three'

import { LiveController } from '#src/engine/live-controller'
import type { StageGestures } from '#src/engine/stage-gestures'
import type { Ticker } from '#src/engine/ticker'
import type { GestureHandlers } from '#src/engine/types'
import type { MaskStore } from '#src/stores/mask'
import type { ViewStore } from '#src/stores/view'
import { VIEW_PLAN } from '#src/stores/view-constants'
import { TOKENS } from '#src/tokens'
import type { LightView } from '#src/views/light'

import {
  CAMERA_FAR,
  CAMERA_FOV,
  CAMERA_NEAR,
  DOUBLE_TAP_ZOOM,
  FACE_HEIGHT,
  GLIDE,
  SPRING,
  TURN_ZOOM_DAMPING,
  WHEEL_IDLE,
  ZOOM_BACKTRACK,
} from './constants'
import type { Motion, Size, StageView } from './types'
import {
  clamp,
  frameAt,
  freeZone,
  glide,
  isPortrait,
  lensFor,
  lowestTilt,
  restAt,
  spring,
  turnRate,
  zoomAt,
} from './utils'

/**
 * Ведёт камеру и поворотный узел к целям стора и переводит в эти цели жесты. Поворот за пальцем меняется сразу, без
 * пружины; наклон, масштаб и поворот по команде догоняют цель. Кадры идут, только пока что-то ещё не дошло.
 */
@injectable()
export class CameraController extends LiveController {
  readonly camera = new PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR)
  /** Поворачивается вокруг вертикали через точку лица. Ноль — пол. */
  readonly turntable = new Group()

  private readonly store: ViewStore
  private readonly mask: Pick<MaskStore, 'shown'>
  private readonly gestures: Pick<StageGestures, 'start' | 'stop'>
  private readonly light: LightView
  private readonly ticker: Pick<Ticker, 'add' | 'invalidate'>
  /** Настройку могут переключить на ходу, поэтому её спрашивают на каждом шаге. */
  private readonly reducedMotion: Pick<MediaQueryList, 'matches'>

  private size: Size = { width: 1, height: 1 }
  private turn: Motion
  private tilt: Motion
  private zoom: Motion
  /** Где остановится инерция. Стор показывает другую цель — значит, пришла команда, и ведёт пружина. */
  private glideTarget: number | null = null
  /** Сколько секунд молчит колесо; `null` — ждать конца его жеста незачем. */
  private wheelIdle: number | null = null
  /** Куда ведут масштаб: сторона и самая дальняя точка в ней. */
  private lead = { direction: 0, zoom: 0 }
  private stopAnimation: (() => void) | null = null

  constructor(
    @inject(TOKENS.viewStore) store: ViewStore,
    @inject(TOKENS.maskStore) mask: Pick<MaskStore, 'shown'>,
    @inject(TOKENS.stageGestures) gestures: Pick<StageGestures, 'start' | 'stop'>,
    @inject(TOKENS.lightView) light: LightView,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'add' | 'invalidate'>,
    @inject(TOKENS.window) window: Pick<Window, 'matchMedia'>
  ) {
    super()
    this.store = store
    this.mask = mask
    this.gestures = gestures
    this.light = light
    this.ticker = ticker
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.turn = restAt(store.turn)
    this.tilt = restAt(store.tilt)
    this.zoom = restAt(store.zoom)
  }

  mount(): void {
    this.watch(
      () => [this.store.turn, this.store.tilt, this.store.zoom, this.store.insets],
      () => this.follow()
    )
    this.watch(
      () => this.mask.shown !== null,
      (isShown) => {
        if (isShown) this.gestures.start(this.handlers)
        else this.returnToStart()
      }
    )
  }

  /** Что на экране сейчас. */
  get view(): StageView {
    const { size } = this
    const { insets } = this.store
    const zone = freeZone({ ...size, insets })
    const frame = frameAt(this.zoom.value, zone.width / zone.height)
    return {
      turn: this.turn.value,
      zoom: this.zoom.value,
      face: {
        x: insets.left + zone.width * (0.5 + frame.shift),
        y: insets.top + zone.height * (0.5 + frame.centerY / frame.height),
      },
      height: size.height,
    }
  }

  /** Размер канваса в CSS-пикселях. */
  resize(width: number, height: number): void {
    this.size = { width, height }
    this.reportTiltMin()
    this.place()
  }

  override destroy(): void {
    super.destroy()
    this.gestures.stop()
    this.stopAnimation?.()
    this.stopAnimation = null
    this.turntable.removeFromParent()
  }

  private readonly handlers: GestureHandlers = {
    onGrab: () => this.holdTurn(this.turn.value),
    onDrag: (dx, dy) => {
      const rate = this.turnRate
      this.holdTurn(this.turn.value + dx * rate)
      if (dy !== 0) this.store.tiltBy(dy * rate)
    },
    onRelease: (speed) => {
      const velocity = clamp(speed * this.turnRate, -GLIDE.speedMax, GLIDE.speedMax)
      if (velocity === 0 || this.reducedMotion.matches) return
      this.glideTarget = this.turn.value + velocity / GLIDE.friction
      this.store.turnTo(this.glideTarget)
    },
    onPinch: (factor) => this.scale(factor),
    onPinchEnd: () => this.finishScale(),
    onWheel: (factor) => {
      this.wheelIdle = 0
      this.scale(factor)
      // Застрять масштаб может только между планами
      if (!this.store.isBetweenPlans) this.wheelIdle = null
      this.follow()
    },
    onDoubleTap: () => {
      if (this.store.plan === VIEW_PLAN.close) this.store.zoomTo(DOUBLE_TAP_ZOOM)
      else this.store.showPlan(VIEW_PLAN.close)
    },
  }

  /** Поворот под пальцем: на экране сразу цель. */
  private holdTurn(angle: number): void {
    this.glideTarget = null
    this.turn = restAt(angle)
    this.store.turnTo(angle)
  }

  private scale(factor: number): void {
    const { aspect } = this
    const zoom = zoomAt(frameAt(this.store.zoom, aspect).height / factor, aspect)
    if (this.lead.direction === 0) this.lead.zoom = this.store.zoom

    const step = zoom - this.lead.zoom
    // Дрожь пальцев в конце жеста сторону не меняет
    if (step * this.lead.direction > 0 || this.lead.direction === 0 || Math.abs(step) > ZOOM_BACKTRACK) {
      this.lead = { direction: Math.sign(step), zoom }
    }
    this.store.zoomTo(zoom)
  }

  /** Жест кончился: между общим и близким планом камера доходит до того, к которому вели. */
  private finishScale(): void {
    const { direction } = this.lead
    this.lead = { direction: 0, zoom: 0 }
    this.wheelIdle = null
    if (this.store.isBetweenPlans) this.store.showPlan(direction > 0 ? VIEW_PLAN.close : VIEW_PLAN.full)
  }

  private returnToStart(): void {
    this.gestures.stop()
    this.finishScale()
    this.store.reset()
    this.jump()
    this.follow()
  }

  /** Цели изменились: запускает движение, а если всё уже на месте — рисует один кадр. */
  private follow(): void {
    this.reportTiltMin()
    if (this.reducedMotion.matches) this.jump()
    if (!this.isResting) {
      this.stopAnimation ??= this.ticker.add(this.update)
      return
    }
    this.place()
    this.ticker.invalidate()
  }

  private readonly update = (delta: number): void => {
    if (this.reducedMotion.matches) {
      this.jump()
    } else {
      const { turn, tilt, zoom } = this.store
      if (turn !== this.glideTarget) this.glideTarget = null
      this.turn =
        this.glideTarget !== null
          ? glide(this.turn, turn, GLIDE.friction, delta)
          : spring(this.turn, turn, SPRING.turn, delta)
      this.tilt = spring(this.tilt, tilt, SPRING.tilt, delta)
      this.zoom = spring(this.zoom, zoom, SPRING.zoom, delta)
    }
    this.place()

    if (this.wheelIdle !== null) {
      this.wheelIdle += delta
      if (this.wheelIdle >= WHEEL_IDLE) this.finishScale()
    }
    if (!this.isResting) return
    this.stopAnimation?.()
    this.stopAnimation = null
  }

  /** Ставит вид сразу в цели. */
  private jump(): void {
    this.turn = restAt(this.store.turn)
    this.tilt = restAt(this.store.tilt)
    this.zoom = restAt(this.store.zoom)
  }

  private get isResting(): boolean {
    const { turn, tilt, zoom } = this.store
    return this.wheelIdle === null && this.turn.value === turn && this.tilt.value === tilt && this.zoom.value === zoom
  }

  private get aspect(): number {
    const { width, height } = freeZone({ ...this.size, insets: this.store.insets })
    return width / height
  }

  private get turnRate(): number {
    return turnRate(this.size, this.zoom.value, TURN_ZOOM_DAMPING)
  }

  private reportTiltMin(): void {
    this.store.reportTiltMin(lowestTilt(frameAt(this.store.zoom, this.aspect)))
  }

  /** Ставит камеру, поворотный узел и свет по текущим значениям. */
  private place(): void {
    const { size, camera } = this
    const { insets } = this.store
    const zone = freeZone({ ...size, insets })
    const frame = frameAt(this.zoom.value, zone.width / zone.height)
    const { distance, fov } = lensFor(frame.height)
    // Масштаб в пути, и пол может мешать раньше, чем это узнает стор
    const tilt = Math.max(this.tilt.value, lowestTilt(frame))
    const [sin, cos] = [Math.sin(tilt), Math.cos(tilt)]

    this.turntable.rotation.y = this.turn.value
    // Орбита вокруг лица: на экране оно остаётся на месте
    camera.position.set(0, FACE_HEIGHT + frame.centerY * cos + distance * sin, distance * cos - frame.centerY * sin)
    camera.rotation.x = -tilt
    camera.fov = fov
    // Кадр строится в свободной зоне, канвас шире её на полосы интерфейса; мир при этом не двигается
    camera.setViewOffset(
      zone.width,
      zone.height,
      -insets.left - frame.shift * zone.width,
      -insets.top,
      size.width,
      size.height
    )
    this.light.setFrame({
      isPortrait: isPortrait(zone.width / zone.height),
      height: (frame.height * size.height) / zone.height,
      fullShare: frame.fullShare,
    })
  }
}
