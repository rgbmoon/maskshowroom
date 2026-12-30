import { injectable } from 'inversify'
import { CanvasTexture, Color, RedFormat, Vector4 } from 'three'
import type { Texture } from 'three'

import { WORD_ANISOTROPY } from './constants'
import type { Lettering, Rect } from './types'
import type { WordPair, WordUniforms } from './word-shader'

/** Надпись и место на экране, под которое она набрана. */
type Written = { texture: Texture; place: Rect } | null

/** Название маски на стене. На время волны их две: прежнее снаружи круга и новое внутри. */
@injectable()
export class WordView {
  readonly uniforms: WordPair = { outside: createUniforms(), inside: createUniforms() }
  private current: Written = null
  private previous: Written = null
  private isHidden = false

  /** Пишет надпись вместо текущей. `null` стирает её. */
  write(lettering: Lettering | null): void {
    this.current?.texture.dispose()
    this.current = lettering && { texture: createTexture(lettering.image), place: lettering.place }
    this.uniforms.inside.letters.value = this.current?.texture ?? null
  }

  /** Красит новую надпись, `#rrggbb`. */
  setColor(color: string): void {
    this.uniforms.inside.color.value.set(color)
  }

  /** Отдаёт текущую надпись и её цвет наружу круга: внутри пусто, пока не напишут следующую. */
  keepPrevious(): void {
    this.dropPrevious()
    this.previous = this.current
    this.current = null
    const { outside, inside } = this.uniforms
    outside.letters.value = inside.letters.value
    outside.color.value.copy(inside.color.value)
    inside.letters.value = null
  }

  /** Освобождает прежнюю надпись: волна прошла. */
  dropPrevious(): void {
    this.previous?.texture.dispose()
    this.previous = null
    this.uniforms.outside.letters.value = null
  }

  /** Возвращает прежнюю надпись вместо новой: волна закрылась обратно. */
  restorePrevious(): void {
    this.write(null)
    this.current = this.previous
    this.previous = null
    const { outside, inside } = this.uniforms
    inside.letters.value = outside.letters.value
    inside.color.value.copy(outside.color.value)
    outside.letters.value = null
  }

  /** Ставит надписи на стену: `toWall` переводит место на экране в место на стене, метры, `y` — низ. */
  place(toWall: (place: Rect) => Rect, opacity: number): void {
    const { outside, inside } = this.uniforms
    for (const [written, uniforms] of [
      [this.previous, outside],
      [this.current, inside],
    ] as const) {
      uniforms.opacity.value = written && !this.isHidden ? opacity : 0
      if (!written) continue
      const { x, y, width, height } = toWall(written.place)
      uniforms.place.value.set(x, y, 1 / width, 1 / height)
    }
  }

  /** Прячет надпись, пока идёт `draw`: на снимке маски её нет. */
  whileHidden<T>(draw: () => T): T {
    const { outside, inside } = this.uniforms
    const opacities = [outside.opacity.value, inside.opacity.value]
    this.isHidden = true
    outside.opacity.value = inside.opacity.value = 0
    try {
      return draw()
    } finally {
      this.isHidden = false
      ;[outside.opacity.value, inside.opacity.value] = opacities
    }
  }

  destroy(): void {
    this.write(null)
    this.dropPrevious()
  }
}

const createUniforms = (): WordUniforms => ({
  letters: { value: null },
  place: { value: new Vector4() },
  color: { value: new Color() },
  opacity: { value: 0 },
})

/** Хватает одного канала: в нём, насколько точка закрыта буквой. */
const createTexture = (image: HTMLCanvasElement): Texture => {
  const texture = new CanvasTexture(image)
  texture.format = RedFormat
  // Стену видно под углом, когда камеру наклоняют
  texture.anisotropy = WORD_ANISOTROPY
  return texture
}
