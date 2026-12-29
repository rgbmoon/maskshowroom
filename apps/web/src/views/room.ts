import { injectable } from 'inversify'
import { Mesh, MeshLambertMaterial } from 'three'

import { createCyclorama } from './utils'

/** Комната: пол и стена одного цвета без швов. Ноль `root` — пол под точкой лица. */
@injectable()
export class RoomView {
  readonly root: Mesh
  // Цвет стены рассчитан, тональная компрессия его сдвинула бы. Шум скрывает ступени на плавном градиенте
  private readonly material = new MeshLambertMaterial({ toneMapped: false, dithering: true })

  constructor() {
    this.root = new Mesh(createCyclorama(), this.material)
    this.root.receiveShadow = true
  }

  /** Красит стену и пол, `#rrggbb`. */
  setColor(color: string): void {
    this.material.color.set(color)
  }

  destroy(): void {
    this.root.removeFromParent()
    this.root.geometry.dispose()
    this.material.dispose()
  }
}
