import { inject, injectable } from 'inversify'

import { TOKENS } from '#src/tokens'

import { WORD_DENSITY, WORD_FONT, WORD_IMAGE_MAX, WORD_LINE, WORD_MARGIN } from './constants'
import { fitText } from './lettering'
import type { MeasureLine } from './lettering'
import type { Lettering, Rect } from './types'

const fontOf = (size: number): string => `${WORD_FONT.weight} ${size}px '${WORD_FONT.family}', ${WORD_FONT.fallback}`

/** Набирает название маски шрифтом сайта и рисует его на канвасе вне страницы. */
@injectable()
export class Typesetter {
  private readonly document: Document

  constructor(@inject(TOKENS.window) window: Pick<Window, 'document'>) {
    this.document = window.document
  }

  /** Ждёт шрифт. Не загрузился — буквы нарисует запасной, такой же, как у заголовков страницы. */
  async load(): Promise<void> {
    try {
      await this.document.fonts.load(`${WORD_FONT.weight} 100px '${WORD_FONT.family}'`)
    } catch {
      // Отказ сети: см. выше
    }
  }

  /** Рисует название в левом верхнем углу зоны, CSS-пиксели. `null`, если писать нечего или негде. */
  typeset(title: string, zone: Rect): Lettering | null {
    const image = this.document.createElement('canvas')
    const context = image.getContext('2d')
    if (!context) return null

    const measure: MeasureLine = (line, size) => {
      context.font = fontOf(size)
      const { width, actualBoundingBoxAscent, actualBoundingBoxDescent } = context.measureText(line)
      return { width, ascent: actualBoundingBoxAscent, descent: Math.max(0, actualBoundingBoxDescent) }
    }
    const block = fitText(title, zone, measure)
    if (!block) return null

    const [width, height] = [block.width + 2 * WORD_MARGIN, block.height + 2 * WORD_MARGIN]
    const density = Math.min(WORD_DENSITY, WORD_IMAGE_MAX / Math.max(width, height))
    image.width = Math.ceil(width * density)
    image.height = Math.ceil(height * density)
    context.fillStyle = '#000'
    context.fillRect(0, 0, image.width, image.height)
    context.fillStyle = '#fff'
    // Масштабом, а не кеглем: у шрифта от кегля зависит рисунок букв, и строка вышла бы не той ширины, что измерена
    context.scale(image.width / width, image.height / height)
    context.font = fontOf(block.size)
    block.lines.forEach((line, index) => {
      context.fillText(line, WORD_MARGIN, WORD_MARGIN + block.baseline + index * WORD_LINE * block.size)
    })
    return { image, place: { x: zone.x - WORD_MARGIN, y: zone.y - WORD_MARGIN, width, height } }
  }
}
