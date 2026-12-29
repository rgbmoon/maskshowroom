import {
  CLIMB,
  CLIMB_RETRY,
  DESCENT,
  HANG,
  JUDGE_WINDOW,
  LEVEL_CHANGE,
  SETTLE_FRAMES,
  SLOW_FACTOR,
  TARGET_FPS,
  TUNING,
} from './constants'
import type { FrameReport, QualityStep } from './types'
import { qualitySteps } from './utils'

const NOTHING = { frames: 0, slow: 0, duration: 0 }

/**
 * Судья качества: по времени кадров решает, на какой ступени лестницы стоять. О сцене не знает и сам ничего не меняет.
 * Время — миллисекунды по любым часам, лишь бы они шли вперёд.
 */
export class Quality {
  private steps: readonly QualityStep[]
  private index = 0
  /** Куда решено перейти: смена ждёт удобного момента. */
  private target = 0
  private decidedAt = 0
  private changedAt = 0
  /** Когда был последний подъём, который ещё может не удаться. */
  private climbedAt: number | null = null
  private climbWait: number = CLIMB.wait

  /** Окно, по которому решается спуск, и средний кадр прошлого окна. */
  private window = NOTHING
  private mean = 0
  /** Кадры без потолка частоты с начала ступени: по ним решается подъём. */
  private free = NOTHING
  private unsettled: number = SETTLE_FRAMES
  private hasHung = false

  constructor(pixelRatio: number) {
    this.steps = qualitySteps(pixelRatio)
  }

  get step(): QualityStep {
    return this.steps[this.index]
  }

  /** Плотность экрана: ступени, которые на нём ничего не меняют, пропускаются. */
  setPixelRatio(pixelRatio: number): void {
    const { level } = this.step
    this.steps = qualitySteps(pixelRatio)
    this.stand(level)
    this.interrupt()
  }

  /** Встаёт на ступень с этим номером или на ближайшую перед ней. */
  stand(level: number): void {
    this.index = Math.max(
      0,
      this.steps.findLastIndex((step) => step.level <= level)
    )
    this.target = this.index
  }

  /** Обрыв: прошлые кадры о скорости следующих ничего не говорят. Накопленное для подъёма остаётся. */
  interrupt(): void {
    this.window = NOTHING
    this.unsettled = SETTLE_FRAMES
    this.hasHung = false
  }

  /**
   * Находит ступень до первого показа. `draw` рисует кадр на текущей ступени до конца и возвращает его время; самый первый
   * нарисовать пришлось бы и так, поэтому в срок пробы он не входит.
   */
  tune(draw: () => number, now: () => number): void {
    draw()
    let left = TUNING.limit
    const measure = () => {
      const duration = draw()
      left -= duration
      return duration
    }
    for (let i = 1; i < TUNING.settleFrames; i++) measure()

    while (this.step.level < TUNING.levelMax) {
      const mean = this.sample(measure, () => left > 0)
      if (mean === null) break
      const limit = this.steps.findLastIndex(({ level }) => level <= TUNING.levelMax)
      this.index = Math.min(limit, this.lower(mean))
      if (left <= 0) break
      measure()
    }
    this.target = this.index
    this.changedAt = now()
    this.free = NOTHING
    this.interrupt()
  }

  /** Учитывает кадр, который шёл следом за прошлым. После него `step` может стать другой. */
  frame(report: FrameReport): void {
    if (this.target !== this.index && this.change(report)) return
    if (this.unsettled > 0) {
      this.unsettled -= 1
      return
    }

    const isHang = report.duration > HANG && !this.hasHung
    this.hasHung = report.duration > HANG
    if (isHang) return

    this.count(report)
    this.judgeWindow(report)
    this.judgeClimb(report)
  }

  /** Средний кадр пробы, если они медленные, иначе `null`. Останавливается, как только ответ ясен или вышел срок. */
  private sample(measure: () => number, hasTime: () => boolean): number | null {
    let [frames, slow, duration] = [0, 0, 0]
    do {
      const time = measure()
      frames += 1
      duration += time
      if (isSlow(time, TARGET_FPS)) slow += 1
    } while (hasTime() && slow < TUNING.slowFrames && frames - slow <= TUNING.frames - TUNING.slowFrames)
    return slow >= TUNING.slowFrames || slow > frames / 2 ? duration / frames : null
  }

  private count({ duration, fps }: FrameReport): void {
    // Кадр сравнивается с обещанным на этой ступени: там, где обещано 30, и под пальцем больше не ждём
    this.window = add(this.window, duration, isSlow(duration, this.promise(fps)))
    if (fps >= TARGET_FPS) this.free = add(this.free, duration, isSlow(duration, TARGET_FPS))
  }

  private judgeWindow(report: FrameReport): void {
    const { frames, slow, duration } = this.window
    const isLong = duration >= JUDGE_WINDOW.durationMax
    if (!isLong && (duration < JUDGE_WINDOW.duration || frames < JUDGE_WINDOW.frames)) return

    this.window = NOTHING
    this.mean = duration / frames
    if (slow / frames > DESCENT.slowShare) {
      const isFull = this.promise(report.fps) >= TARGET_FPS
      this.decide(isFull ? this.lower(this.mean) : this.lower(0), report)
    } else if (this.target > this.index) {
      // Полегчало раньше, чем дошло до смены
      this.target = this.index
    }
  }

  private judgeClimb(report: FrameReport): void {
    if (this.index === 0 || this.target !== this.index || this.free.frames < CLIMB.frames) return
    if (report.time - this.changedAt <= this.climbWait) return
    if (this.free.slow / this.free.frames < CLIMB.slowShare) this.decide(this.index - 1, report)
    else this.free = NOTHING
  }

  private decide(target: number, report: FrameReport): void {
    // Решение, которое уже ждёт, отсчёт заново не начинает: иначе в покое смены не дождаться
    if (this.target === this.index) this.decidedAt = report.time
    this.target = target
    if (this.target !== this.index) this.change(report)
  }

  /** Меняет ступень, если момент удобный. `false` — придётся подождать. */
  private change({ time, isHeld, isMoving }: FrameReport): boolean {
    const isDescent = this.target > this.index
    if (isHeld) {
      if (!isDescent || this.mean <= LEVEL_CHANGE.urgentFrom) return false
    } else if (!isMoving && time - this.decidedAt < LEVEL_CHANGE.rest) return false

    if (!isDescent) this.climbedAt = time
    else if (this.climbedAt !== null && time - this.climbedAt < CLIMB_RETRY.trial) {
      this.climbWait = Math.min(CLIMB_RETRY.waitMax, this.climbWait * 2)
      this.climbedAt = null
    }
    this.index = this.target
    this.changedAt = time
    this.free = NOTHING
    this.interrupt()
    return true
  }

  /** Ступень ниже; при таком среднем кадре — через одну. */
  private lower(mean: number): number {
    return Math.min(this.steps.length - 1, this.index + (mean > DESCENT.doubleFrom ? 2 : 1))
  }

  private promise(fps: number): number {
    return Math.min(TARGET_FPS, fps, this.step.fps)
  }
}

const isSlow = (duration: number, fps: number): boolean => duration > (1000 / fps) * SLOW_FACTOR

const add = ({ frames, slow, duration }: typeof NOTHING, time: number, isSlowFrame: boolean): typeof NOTHING => ({
  frames: frames + 1,
  slow: slow + (isSlowFrame ? 1 : 0),
  duration: duration + time,
})
