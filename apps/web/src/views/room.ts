import { inject, injectable } from 'inversify'
import { Color, Mesh, MeshLambertMaterial, Vector2, Vector3, Vector4 } from 'three'

import { TOKENS } from '#src/tokens'

import { SIDES } from './constants'
import { floorShader } from './floor-shader'
import type { FloorUniforms } from './floor-shader'
import { extendShader } from './shader'
import type { Sole } from './types'
import { createCyclorama } from './utils'
import { WaveView } from './wave'
import { waveShader } from './wave-shader'
import { WordView } from './word'
import { wordShader } from './word-shader'

/** Комната: пол и стена одного цвета без швов, на стене — название маски. Ноль `root` — пол под точкой лица. */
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
  /** Цвет снаружи круга волны. */
  private readonly previousColor = { value: new Color() }
  private soles: readonly Sole[] = []

  constructor(
    @inject(TOKENS.waveView) wave: WaveView = new WaveView(),
    @inject(TOKENS.wordView) word: WordView = new WordView()
  ) {
    extendShader(this.material, [
      floorShader(this.floor),
      waveShader(wave.uniforms),
      wordShader(word.uniforms, this.previousColor),
    ])
    this.root = new Mesh(createCyclorama(), this.material)
    this.root.receiveShadow = true
    // Поворот фигуры уже применён к узлам: следить за ним отдельно не нужно
    this.root.onBeforeRender = () => this.placeSoles()
  }

  /** Красит стену и пол, `#rrggbb`. */
  setColor(color: string): void {
    this.material.color.set(color)
  }

  /** Оставляет текущий цвет снаружи круга волны: следующий `setColor` красит только внутри. */
  keepPrevious(): void {
    this.previousColor.value.copy(this.material.color)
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
