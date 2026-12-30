import { inject, injectable } from 'inversify'
import { Group } from 'three'
import type { Object3D, Texture } from 'three'

import { TOKENS } from '#src/tokens'

import { NO_CORRECTION, WAVE_SIDE } from './constants'
import type { FitCorrection } from './types'
import { WaveView } from './wave'
import { WornMask } from './worn-mask'

/**
 * Маска на лице. Ноль `root` — точка лица на уровне глаз: X вбок, Y вверх, Z вперёд, метры. Модель сначала
 * поворачивается, затем садится на лицо по габаритам, а множитель масштаба и сдвиг применяются поверх посадки. На время
 * волны масок две: прежняя видна снаружи круга, новая — внутри.
 */
@injectable()
export class MaskView {
  readonly root = new Group()
  private readonly wave: WaveView
  private current: WornMask | null = null
  private previous: WornMask | null = null
  private fit: FitCorrection = NO_CORRECTION
  private reflections: Texture | null = null

  constructor(@inject(TOKENS.waveView) wave: WaveView = new WaveView()) {
    this.wave = wave
  }

  /**
   * Показывает модель вместо прежней и забирает её себе: память прежней освобождается. `null` убирает маску. Поправки
   * новой маски передаются сразу, чтобы она не показалась с чужими; без них остаются текущие. Если модель не удалось
   * посадить, прежняя остаётся на месте.
   */
  setModel(model: Object3D | null, fit: FitCorrection = this.fit): void {
    const next = model && this.wear(model, fit)
    this.dropPrevious()
    this.current?.destroy()
    this.current = next
    this.fit = fit
  }

  /**
   * Надевает модель рядом с прежней маской: граница волны делит их. Тень пока бросает прежняя. Забирает модель и отвечает
   * на ошибку посадки так же, как `setModel`.
   */
  swapModel(model: Object3D, fit: FitCorrection): void {
    const next = this.wear(model, fit)
    this.dropPrevious()
    this.previous = this.current
    this.current = next
    this.fit = fit
    this.previous?.setSide(WAVE_SIDE.outside)
    next.setSide(WAVE_SIDE.inside)
    this.passShadow(false)
  }

  /** Какая из двух масок бросает тень: новая или прежняя. */
  passShadow(isNew: boolean): void {
    if (!this.previous) return
    this.previous.setShadow(!isNew)
    this.current?.setShadow(isNew)
  }

  /** Снимает прежнюю маску и освобождает её память: волна прошла. */
  dropPrevious(): void {
    if (!this.previous) return
    this.passShadow(true)
    this.previous.destroy()
    this.previous = null
    this.current?.setSide(WAVE_SIDE.both)
  }

  /** Меняет поправки к посадке у новой маски. Габариты пересчитываются, только когда меняется поворот. */
  setFit(fit: FitCorrection): void {
    this.fit = fit
    this.current?.setFit(fit)
  }

  /** Меняет карту отражений у текущих и следующих масок. Память карты освобождает тот, кто её сделал. */
  setReflections(reflections: Texture | null): void {
    this.reflections = reflections
    this.current?.setReflections(reflections)
    this.previous?.setReflections(reflections)
  }

  destroy(): void {
    this.setModel(null)
    this.root.removeFromParent()
  }

  private wear(model: Object3D, fit: FitCorrection): WornMask {
    const mask = new WornMask(model, fit, this.wave.uniforms)
    mask.setReflections(this.reflections)
    this.root.add(mask.root)
    return mask
  }
}
