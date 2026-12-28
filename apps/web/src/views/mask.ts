import { injectable } from 'inversify'
import { Box3, Group, MathUtils } from 'three'
import type { Object3D } from 'three'

import { disposeObject } from '#src/engine/utils'

import type { FitCorrection } from './types'
import { placeOnFace } from './utils'

/** Маска на лице. Ноль `root` — точка лица на уровне глаз: X вбок, Y вверх, Z вперёд, метры. */
@injectable()
export class MaskView {
  readonly root = new Group()
  /** Автоматическая посадка. Поправки лежат уровнем выше, на `root` их нет: он принадлежит сцене. */
  private readonly placement = new Group()
  private readonly correction = new Group()
  private model: Object3D | null = null

  constructor() {
    this.root.add(this.correction)
    this.correction.add(this.placement)
  }

  /** Показывает модель вместо прежней и забирает её себе: память прежней освобождается. `null` убирает маску. */
  setModel(model: Object3D | null): void {
    if (this.model) {
      this.placement.remove(this.model)
      disposeObject(this.model)
    }
    this.model = model
    if (!model) return

    // Габариты считаются до вставки в сцену, пока на модель не действуют чужие преобразования
    const { min, max } = new Box3().setFromObject(model, true)
    const { scale, position } = placeOnFace({ min: min.toArray(), max: max.toArray() })
    this.placement.scale.setScalar(scale)
    this.placement.position.fromArray(position)
    this.placement.add(model)
  }

  /** Поправляет автоматическую посадку: масштаб и поворот идут вокруг точки лица. */
  setFit({ scale, offset, rotation }: FitCorrection): void {
    const [x, y, z] = rotation.map(MathUtils.degToRad)
    this.correction.scale.setScalar(scale)
    this.correction.position.fromArray(offset).divideScalar(1000)
    this.correction.rotation.set(x, y, z, 'XYZ')
  }

  destroy(): void {
    this.setModel(null)
    this.root.removeFromParent()
  }
}
