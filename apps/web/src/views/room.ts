import { injectable } from 'inversify'
import { Mesh, MeshLambertMaterial, Vector2, Vector3, Vector4 } from 'three'

import { SIDES } from './constants'
import { installFloorShader } from './floor-shader'
import type { FloorUniforms } from './floor-shader'
import type { Sole } from './types'
import { createCyclorama } from './utils'

/** Комната: пол и стена одного цвета без швов. Ноль `root` — пол под точкой лица. */
@injectable()
export class RoomView {
  readonly root: Mesh
  // Цвет стены рассчитан, тональная компрессия его сдвинула бы. Шум скрывает ступени на плавном градиенте
  private readonly material = new MeshLambertMaterial({ toneMapped: false, dithering: true })
  private readonly floor: FloorUniforms = {
    soles: { value: SIDES.map(() => new Vector4()) },
    soleLifts: { value: SIDES.map(() => new Vector2()) },
    soleShade: { value: 0 },
  }
  private soles: readonly Sole[] = []

  constructor() {
    installFloorShader(this.material, this.floor)
    this.root = new Mesh(createCyclorama(), this.material)
    this.root.receiveShadow = true
    // Поворот фигуры уже применён к узлам: следить за ним отдельно не нужно
    this.root.onBeforeRender = () => this.placeSoles()
  }

  /** Красит стену и пол, `#rrggbb`. */
  setColor(color: string): void {
    this.material.color.set(color)
  }

  /** Рисует тени под этими подошвами и ведёт их вслед за стопами. Пустой список тени убирает. */
  setSoles(soles: readonly Sole[]): void {
    this.soles = soles
    this.floor.soleShade.value = soles.length > 0 ? 1 : 0
  }

  destroy(): void {
    this.root.removeFromParent()
    this.root.geometry.dispose()
    this.material.dispose()
  }

  private placeSoles(): void {
    this.soles.forEach(({ heel, toe }, index) => {
      const [back, front] = [heel, toe].map((end) => new Vector3().setFromMatrixPosition(end.matrixWorld))
      this.floor.soles.value[index].set(back.x, back.z, front.x, front.z)
      this.floor.soleLifts.value[index].set(Math.max(0, back.y), Math.max(0, front.y))
    })
  }
}
