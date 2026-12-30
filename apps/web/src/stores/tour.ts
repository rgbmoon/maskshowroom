import { inject, injectable } from 'inversify'
import { action, computed, makeObservable, observable } from 'mobx'

import { TOKENS } from '#src/tokens'

import type { MaskStore } from './mask'
import { DEMO_SHARE, demoZoom, TOUR_DEMO, TOUR_GOAL, TOUR_MEMORY, TOUR_PHASE, TOUR_STEP } from './tour-constants'
import type { TourPhase, TourStep } from './tour-constants'
import type { ViewStore } from './view'
import { PLAN_ZOOM, VIEW_PLAN } from './view-constants'
import type { MaskLook } from './wave-types'

const STEPS = Object.values(TOUR_STEP)

type Seen = { turn: number; zoom: number; shownId: string | null }

/**
 * Знакомство с управлением: тур по шагам и одиночные клавиши. Выбор посетителя помнит браузер. Шаг показывает сама
 * фигура, а засчитывается он по тому, что изменилось в виде и на сцене: жестом, кнопкой или клавишей — всё равно.
 */
@injectable()
export class TourStore {
  /** Шаги этого тура: с одной маской менять нечего. */
  @observable.ref steps: readonly TourStep[] = STEPS
  @observable step: TourStep = TOUR_STEP.turn
  @observable phase: TourPhase = TOUR_PHASE.off
  /** Фигуру сейчас ведёт показ. */
  @observable isShowing = false
  /** Соседняя маска, которую тур предлагает надеть. `null` — предлагать нечего или некому. */
  @observable.struct next: MaskLook | null = null
  /** Номер ожидания: каждое новое начинается сначала. */
  @observable wait = 0
  /** Действуют ли одиночные клавиши везде. Выключенные — только при фокусе на сцене. */
  @observable singleKeys: boolean
  readonly done = observable.set<TourStep>()

  private isSeen: boolean
  private readonly view: ViewStore
  private readonly mask: Pick<MaskStore, 'shownId'>
  private readonly window: Pick<Window, 'localStorage'>

  /** Каким был вид, когда на него смотрели в последний раз. Свои изменения тур вносит и сюда. */
  private seen: Seen = { turn: 0, zoom: 0, shownId: null }
  /** Вид, от которого идёт показ. */
  private start = { turn: 0, zoom: 0 }
  private turned = 0
  private lowestZoom = 0
  /** Пальцы и кнопка мыши, которые сейчас нажаты. */
  private readonly pointers = new Set<number>()
  private wasTouched = false

  constructor(
    @inject(TOKENS.viewStore) view: ViewStore,
    @inject(TOKENS.maskStore) mask: Pick<MaskStore, 'shownId'>,
    @inject(TOKENS.window) window: Pick<Window, 'localStorage'>
  ) {
    this.view = view
    this.mask = mask
    this.window = window
    this.isSeen = this.recall(TOUR_MEMORY.seen) !== null
    this.singleKeys = this.recall(TOUR_MEMORY.singleKeys) !== 'off'
    makeObservable(this)
  }

  /** Тур на экране: посетитель проходит шаги. */
  @computed
  get isOn(): boolean {
    return this.phase === TOUR_PHASE.step || this.phase === TOUR_PHASE.praise
  }

  /** Первый шаг, который ещё не сделан. */
  @computed
  get nextStep(): TourStep | null {
    return this.steps.find((step) => !this.done.has(step)) ?? null
  }

  /** Маска, комнату которой сейчас приоткрывает показ: последний шаг показывает не фигура, а круг волны. */
  @computed
  get peek(): MaskLook | null {
    return this.isShowing && this.phase === TOUR_PHASE.step && this.step === TOUR_STEP.swap ? this.next : null
  }

  /** Начинает тур, если посетитель его ещё не видел. */
  offer(hasOtherMasks: boolean): void {
    if (!this.isSeen && this.phase === TOUR_PHASE.off) this.open(hasOtherMasks)
  }

  @action
  open(hasOtherMasks: boolean): void {
    this.steps = hasOtherMasks ? STEPS : STEPS.filter((step) => step !== TOUR_STEP.swap)
    this.done.clear()
    this.pointers.clear()
    this.turned = 0
    // Показ рассчитан на близкий план: с него есть куда и приближаться, и отходить
    this.lead(PLAN_ZOOM.close)
    this.enter(TOUR_STEP.turn)
  }

  /** Закрывает тур и больше сам его не предлагает. */
  @action
  skip(): void {
    this.remember(TOUR_MEMORY.seen, '1')
    this.isSeen = true
    this.close()
  }

  /** Закрывает тур, но не считает его увиденным: страница ушла раньше. */
  @action
  close(): void {
    this.phase = TOUR_PHASE.off
    this.isShowing = false
    this.settle()
  }

  /** Похвала кончилась: следующий несделанный шаг или прощание. */
  @action
  advance(): void {
    if (this.phase !== TOUR_PHASE.praise) return
    if (this.nextStep !== null) {
      this.enter(this.nextStep)
      return
    }
    this.skip()
    this.phase = TOUR_PHASE.farewell
  }

  @action
  suggest(next: MaskLook | null): void {
    this.next = next
  }

  /** Ход показа: `time` — сколько он длится, мс. Круги идут подряд, пока посетитель не взялся сам. */
  @action
  play(time: number): void {
    this.notice()
    const { step } = this
    if (!this.isShowing || step === TOUR_STEP.swap) return

    const { duration } = TOUR_DEMO[step]
    const share = Math.min(1, (time % (duration / DEMO_SHARE)) / duration)
    if (step === TOUR_STEP.turn) {
      this.view.turnTo(this.start.turn + TOUR_DEMO.turn.angle * Math.sin(2 * Math.PI * share))
    } else {
      this.view.zoomTo(demoZoom(step, this.start.zoom, share))
    }
    this.look()
    this.lowestZoom = this.seen.zoom
  }

  /** Смотрит, что изменилось не показом, и засчитывает шаги. */
  @action
  notice(): void {
    const { turn, zoom, shownId } = this.seen
    this.look()
    const { seen } = this
    if (!this.isOn || (turn === seen.turn && zoom === seen.zoom && shownId === seen.shownId)) return

    this.yield()
    this.turned += Math.abs(seen.turn - turn)
    this.lowestZoom = Math.min(this.lowestZoom, seen.zoom)
    if (this.turned >= TOUR_GOAL.turn) this.count(TOUR_STEP.turn)
    if (seen.zoom >= this.lowestZoom + TOUR_GOAL.zoom) this.count(TOUR_STEP.closer)
    if (seen.zoom === PLAN_ZOOM.full && zoom !== PLAN_ZOOM.full) this.count(TOUR_STEP.back)
    if (shownId !== null && seen.shownId !== null && shownId !== seen.shownId) this.count(TOUR_STEP.swap)
  }

  /** Посетитель взялся сам: показ останавливается там, где был. */
  @action
  yield(): void {
    this.wasTouched = true
    if (!this.isShowing) return
    this.isShowing = false
    this.wait += 1
  }

  /** Палец или кнопка мыши нажаты. */
  @action
  hold(pointer: number): void {
    this.pointers.add(pointer)
    this.yield()
  }

  /** Отпущены. Масштаб, который показ оставил между планами, возвращается: посетитель его не менял. */
  @action
  release(pointer: number): void {
    this.pointers.delete(pointer)
    if (this.pointers.size === 0 && this.isOn) this.settle()
  }

  /** Нажата клавиша управления: она меняет вид сразу, поэтому ждать отпускания нечего. */
  @action
  takeOver(): void {
    if (!this.isOn) return
    this.yield()
    this.settle()
  }

  /** Ожидание кончилось: показ начинается снова, если посетитель за это время ничего не трогал. */
  @action
  resume(): void {
    if (this.phase !== TOUR_PHASE.step || this.isShowing) return
    if (this.wasTouched || this.pointers.size > 0) {
      this.wasTouched = false
      this.wait += 1
      return
    }
    this.show()
  }

  @action
  setSingleKeys(isOn: boolean): void {
    this.singleKeys = isOn
    this.remember(TOUR_MEMORY.singleKeys, isOn ? 'on' : 'off')
  }

  @action
  private enter(step: TourStep): void {
    this.step = step
    this.phase = TOUR_PHASE.step
    // На общем плане отходить уже некуда
    if (step !== TOUR_STEP.turn && this.view.plan === VIEW_PLAN.full) this.lead(PLAN_ZOOM.close)
    this.show()
  }

  @action
  private show(): void {
    this.look()
    this.start = { turn: this.seen.turn, zoom: this.seen.zoom }
    this.wasTouched = false
    this.isShowing = true
  }

  @action
  private count(step: TourStep): void {
    if (this.done.has(step) || !this.steps.includes(step)) return
    this.done.add(step)
    if (step === this.step) this.phase = TOUR_PHASE.praise
  }

  private settle(): void {
    if (this.view.isBetweenPlans) this.lead(PLAN_ZOOM.close)
  }

  /** Меняет масштаб сам, и шагом посетителя это не считается. */
  private lead(zoom: number): void {
    this.view.zoomTo(zoom)
    this.look()
    this.lowestZoom = zoom
  }

  private look(): void {
    const { turn, zoom } = this.view
    this.seen = { turn, zoom, shownId: this.mask.shownId }
  }

  /** Хранилище бывает закрыто настройками браузера: тогда выбор живёт до перезагрузки. */
  private recall(key: string): string | null {
    try {
      return this.window.localStorage.getItem(key)
    } catch {
      return null
    }
  }

  private remember(key: string, value: string): void {
    try {
      this.window.localStorage.setItem(key, value)
    } catch {
      // Запомнить негде: см. `recall`
    }
  }
}
