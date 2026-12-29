import { injectable } from 'inversify'
import {
  Box3,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
} from 'three'
import type { Material, Object3D, Texture } from 'three'

import { disposeObject } from '#src/engine/utils'

import { MASK_SHADOW_MESH, NO_CORRECTION, SHADOW_LAYER } from './constants'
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
  private reflections: Texture | null = null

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
    if (turned && placement) {
      this.attach(turned, placement)
      prepare(turned)
      reflect(turned, this.reflections)
    }
    if (previous) {
      // Карта отражений общая: вместе с материалами прежней маски она не освобождается
      reflect(previous, null)
      disposeObject(previous)
    }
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

  /** Меняет карту отражений у текущей и следующих масок. Память карты освобождает тот, кто её сделал. */
  setReflections(reflections: Texture | null): void {
    this.reflections = reflections
    if (this.turned) reflect(this.turned, reflections)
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

  const { min, max } = boundsOf(turned)
  return placeOnFace({ min: min.toArray(), max: max.toArray() })
}

/** Габариты видимой маски. Копия для тени упрощена: у маски с ней и без неё посадка должна совпасть. */
const boundsOf = (root: Object3D): Box3 => {
  const copy = findShadowCopy(root)
  const parent = copy?.parent
  copy?.removeFromParent()
  const bounds = new Box3().setFromObject(root, true)
  if (copy) parent?.add(copy)
  return bounds
}

/** Лёгкая копия маски, которую сервер кладёт в модель для тени. У лёгких масок и старых файлов её нет. */
const findShadowCopy = (root: Object3D): Object3D | undefined => root.getObjectByName(MASK_SHADOW_MESH)

/** Готовит маску к свету комнаты. Внешний вид материалов автора не меняется. */
const prepare = (root: Object3D): void => {
  const copy = findShadowCopy(root)
  // На экран копия не попадает: её видит только лампа
  copy?.layers.set(SHADOW_LAYER)

  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    node.castShadow = !copy || node === copy
    node.receiveShadow = node !== copy
    // Общий материал тени three.js помнит текстуру прежней маски и загружает её на видеокарту снова, уже освобождённую
    if (node.castShadow) node.customDepthMaterial = new MeshDepthMaterial()

    for (const material of materialsOf(node as Mesh)) {
      // Обычно тень отбрасывают обратные грани, и у модели без толщины её не было бы
      material.shadowSide = DoubleSide
      // Цвет без освещения уже окончательный
      if (material instanceof MeshBasicMaterial) material.toneMapped = false
    }
  })
}

/** Материалу без освещения карта отражений не нужна. */
const reflect = (root: Object3D, reflections: Texture | null): void => {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    for (const material of materialsOf(node as Mesh)) {
      if (material instanceof MeshStandardMaterial) material.envMap = reflections
    }
  })
}

const materialsOf = ({ material }: Mesh): Material[] => [material].flat()
