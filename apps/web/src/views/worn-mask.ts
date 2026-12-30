import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial } from 'three'
import type { Material, Object3D, Texture } from 'three'

import { disposeObject } from '#src/engine/utils'

import { SHADOW_LAYER, WAVE_SIDE } from './constants'
import { extendShader } from './shader'
import type { FitCorrection, Placement, WaveSide } from './types'
import { findShadowCopy, turnAndPlace } from './utils'
import { waveShader, waveSideShader } from './wave-shader'
import type { WaveUniforms } from './wave-shader'

/**
 * Одна маска на лице вместе с посадкой: модель поворачивается, садится по габаритам, поверх ложатся масштаб и сдвиг.
 * Модель забирает себе. Если посадить её не удалось, конструктор бросает ошибку и модель не меняет.
 */
export class WornMask {
  /** Множитель масштаба и сдвиг из поправок. */
  readonly root = new Group()
  /** Автоматическая посадка. */
  private readonly placement = new Group()
  /** Узел с поворотом, внутри него модель. */
  private readonly turned: Group
  /** Меши, которые бросают тень. */
  private readonly casters: Mesh[] = []
  private readonly side: { value: WaveSide } = { value: WAVE_SIDE.both }
  private fit: FitCorrection

  constructor(model: Object3D, fit: FitCorrection, wave: WaveUniforms) {
    this.turned = new Group().add(model)
    const placement = turnAndPlace(this.turned, fit.rotation)
    this.root.add(this.placement)
    this.fit = fit
    this.applyCorrection(fit)
    this.attach(placement)
    this.prepare(wave)
  }

  /** Меняет поправки к посадке. Габариты пересчитываются, только когда меняется поворот. */
  setFit(fit: FitCorrection): void {
    const isTurnChanged = fit.rotation.some((angle, axis) => angle !== this.fit.rotation[axis])
    this.applyCorrection(fit)
    if (!isTurnChanged) return

    // Габариты считаются вне сцены: там на модель действуют посадка и место лица
    this.turned.removeFromParent()
    this.attach(turnAndPlace(this.turned, fit.rotation))
  }

  /** Меняет карту отражений. Материалу без освещения она не нужна. */
  setReflections(reflections: Texture | null): void {
    for (const material of this.materials) {
      if (material instanceof MeshStandardMaterial) material.envMap = reflections
    }
  }

  /** С какой стороны границы волны видно маску. */
  setSide(side: WaveSide): void {
    this.side.value = side
  }

  /** Бросает ли маска тень. */
  setShadow(isCast: boolean): void {
    for (const mesh of this.casters) mesh.castShadow = isCast
  }

  /** Снимает маску и освобождает её память. */
  destroy(): void {
    this.root.removeFromParent()
    // Карта отражений общая: вместе с материалами маски она не освобождается
    this.setReflections(null)
    disposeObject(this.turned)
  }

  private applyCorrection(fit: FitCorrection): void {
    this.fit = fit
    this.root.scale.setScalar(fit.scale)
    this.root.position.fromArray(fit.offset).divideScalar(1000)
  }

  private attach({ scale, position }: Placement): void {
    this.placement.scale.setScalar(scale)
    this.placement.position.fromArray(position)
    this.placement.add(this.turned)
  }

  /** Готовит маску к свету комнаты и волне. Внешний вид материалов автора не меняется. */
  private prepare(wave: WaveUniforms): void {
    const copy = findShadowCopy(this.turned)
    // На экран копия не попадает: её видит только лампа
    copy?.layers.set(SHADOW_LAYER)

    for (const mesh of this.meshes) {
      mesh.castShadow = !copy || mesh === copy
      mesh.receiveShadow = mesh !== copy
      if (!mesh.castShadow) continue
      this.casters.push(mesh)
      // Общий материал тени three.js помнит текстуру прежней маски и загружает её на видеокарту снова, уже освобождённую
      mesh.customDepthMaterial = new MeshDepthMaterial()
    }

    for (const material of this.materials) {
      const isLit = !(material instanceof MeshBasicMaterial)
      // Обычно тень отбрасывают обратные грани, и у модели без толщины её не было бы
      material.shadowSide = DoubleSide
      // Цвет без освещения уже окончательный
      if (!isLit) material.toneMapped = false
      extendShader(material, [waveShader(wave, isLit), waveSideShader(this.side)])
    }
  }

  private get meshes(): Mesh[] {
    const meshes: Mesh[] = []
    this.turned.traverse((node) => {
      if (node instanceof Mesh) meshes.push(node as Mesh)
    })
    return meshes
  }

  /** Материалы без повторов: один материал могут делить несколько мешей. */
  private get materials(): Set<Material> {
    return new Set(this.meshes.flatMap(({ material }) => material))
  }
}
