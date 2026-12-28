import { injectable } from 'inversify'
import { Box3, Group, MathUtils } from 'three'
import type { Object3D } from 'three'

import { disposeObject } from '#src/engine/utils'

import { NO_CORRECTION } from './constants'
import type { FitCorrection, Placement, Triple } from './types'
import { placeOnFace } from './utils'

/**
 * Маска на лице. Ноль `root` — точка лица на уровне глаз: X вбок, Y вверх, Z вперёд, метры. Модель сначала
 * поворачивается, затем садится на лицо по габаритам, а множитель масштаба и сдвиг применяются поверх посадки.
 */
@injectable()
export class MaskView {
  readonly root = new Group()
  /** Множитель масштаба и сдвиг из поправок. */
  private readonly correction = new Group()
  /** Автоматическая посадка. */
  private readonly placement = new Group()
  /** Узел с поворотом, внутри него модель. */
  private turned: Group | null = null
  private fit: FitCorrection = NO_CORRECTION

  constructor() {
    this.root.add(this.correction)
    this.correction.add(this.placement)
  }

  /**
   * Показывает модель вместо прежней и забирает её себе: память прежней освобождается. `null` убирает маску. Поправки
   * новой маски передаются сразу, чтобы она не показалась с чужими; без них остаются текущие. Если модель не удалось
   * посадить, прежняя остаётся на месте.
   */
  setModel(model: Object3D | null, fit: FitCorrection = this.fit): void {
    const turned = model && new Group().add(model)
    const placement = turned && turnAndPlace(turned, fit.rotation)

    const previous = this.turned
    previous?.removeFromParent()
    this.turned = turned
    this.applyCorrection(fit)
    if (turned && placement) this.attach(turned, placement)
    if (previous) disposeObject(previous)
  }

  /** Меняет поправки к посадке. Габариты пересчитываются, только когда меняется поворот. */
  setFit(fit: FitCorrection): void {
    const isTurnChanged = fit.rotation.some((angle, axis) => angle !== this.fit.rotation[axis])
    this.applyCorrection(fit)
    if (!this.turned || !isTurnChanged) return

    // Габариты считаются вне сцены: там на модель действуют посадка и место лица
    this.turned.removeFromParent()
    this.attach(this.turned, turnAndPlace(this.turned, fit.rotation))
  }

  destroy(): void {
    this.setModel(null)
    this.root.removeFromParent()
  }

  private applyCorrection(fit: FitCorrection): void {
    this.fit = fit
    this.correction.scale.setScalar(fit.scale)
    this.correction.position.fromArray(fit.offset).divideScalar(1000)
  }

  private attach(turned: Group, { scale, position }: Placement): void {
    this.placement.scale.setScalar(scale)
    this.placement.position.fromArray(position)
    this.placement.add(turned)
  }
}

/** Поворачивает узел без родителя и считает посадку по габаритам уже повёрнутой модели. */
const turnAndPlace = (turned: Group, rotation: Triple): Placement => {
  const [x, y, z] = rotation.map(MathUtils.degToRad)
  turned.rotation.set(x, y, z, 'XYZ')
  // `Box3` обновляет узлы по одному, а вершинам со скелетом нужны сразу все кости
  turned.updateMatrixWorld(true)

  const { min, max } = new Box3().setFromObject(turned, true)
  return placeOnFace({ min: min.toArray(), max: max.toArray() })
}
