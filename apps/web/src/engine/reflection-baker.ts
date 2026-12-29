import { PMREMGenerator } from 'three'
import type { Scene, Texture, WebGLRenderer } from 'three'

import type { ReflectionSource } from './types'

/** Снимает карты отражений рендерером канваса и живёт столько же, сколько он. */
export class ReflectionBaker implements ReflectionSource {
  private readonly generator: PMREMGenerator
  private current: ReturnType<PMREMGenerator['fromScene']> | null = null

  constructor(renderer: WebGLRenderer) {
    this.generator = new PMREMGenerator(renderer)
  }

  bake(surroundings: Scene): Texture {
    const previous = this.current
    this.current = this.generator.fromScene(surroundings)
    previous?.dispose()
    return this.current.texture
  }

  dispose(): void {
    this.current?.dispose()
    this.current = null
    this.generator.dispose()
  }
}
