import { injectable } from 'inversify'
import { Color, Vector2 } from 'three'

import { AMBIENT_INTENSITY, WAVE_NO_EDGE } from './constants'
import type { WaveUniforms } from './wave-shader'

/** Граница волны на экране, общая для комнаты, фигуры и масок. Пока волны нет, весь экран внутри круга. */
@injectable()
export class WaveView {
  readonly uniforms: WaveUniforms = {
    waveSize: { value: new Vector2(1, 1) },
    waveCenter: { value: new Vector2() },
    waveRadius: { value: WAVE_NO_EDGE },
    waveAmbient: { value: new Color() },
  }

  /** Ставит круг. Центр — CSS-пиксели от левого верхнего угла канваса, размер канваса и радиус — в них же. */
  setCircle(center: { x: number; y: number }, radius: number, size: { width: number; height: number }): void {
    this.uniforms.waveSize.value.set(size.width, size.height)
    this.uniforms.waveCenter.value.set(center.x, size.height - center.y)
    this.uniforms.waveRadius.value = radius
  }

  /** Убирает границу: на экране только новое. */
  clear(): void {
    this.uniforms.waveRadius.value = WAVE_NO_EDGE
  }

  /** Каким рассеянный свет был до волны, `#rrggbb`: снаружи круга он прежний. */
  setPreviousAmbient(color: string): void {
    this.uniforms.waveAmbient.value.set(color).multiplyScalar(AMBIENT_INTENSITY)
  }
}
