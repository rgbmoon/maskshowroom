import { WORD_LETTERS_MAX, WORD_LINE } from './constants'

/** Размеры строки, CSS-пиксели: ширина, высота над базовой линией и под ней. */
export type LineSize = {
  readonly width: number
  readonly ascent: number
  readonly descent: number
}

/** Меряет строку, набранную таким кеглем. */
export type MeasureLine = (line: string, size: number) => LineSize

/** Набранное название: кегль, строки и размеры всего блока. */
export type TextBlock = {
  readonly size: number
  readonly lines: readonly string[]
  readonly width: number
  readonly height: number
  /** Базовая линия первой строки от верха блока. */
  readonly baseline: number
}

/** Кусок названия, который не рвётся; `gap` — пробел перед ним, если он на той же строке. */
type Piece = { readonly text: string; readonly gap: string }

/** Точность подбора кегля, CSS-пиксели. */
const SIZE_STEP = 0.25

/**
 * Набирает название заглавными самым крупным кеглем, при котором оно входит в зону. Переносится по словам и после дефиса,
 * слово длиннее `WORD_LETTERS_MAX` — ещё и внутри. `null`, если писать нечего или негде.
 */
export const fitText = (
  title: string,
  zone: { width: number; height: number },
  measure: MeasureLine
): TextBlock | null => {
  const pieces = split(title.toUpperCase())
  if (pieces.length === 0 || zone.width <= 0 || zone.height <= 0) return null

  let best: TextBlock | null = null
  // Кегль ищется делением пополам. Выше зоны он не бывает больше полутора раз: заглавная не ниже двух третей кегля
  let [low, high] = [0, zone.height * 1.5]
  while (high - low > SIZE_STEP) {
    const size = (low + high) / 2
    const block = layOut(pieces, size, zone.width, measure)
    if (block.width <= zone.width && block.height <= zone.height) [low, best] = [size, block]
    else high = size
  }
  return best
}

const split = (text: string): Piece[] =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((word) =>
      word
        .split(/(?<=-)(?=[^-])/)
        .flatMap(cut)
        .map((part, index) => ({ text: part, gap: index === 0 ? ' ' : '' }))
    )

/** Делит длинное слово на части почти одной длины: одна буква на последней строке смотрелась бы ошибкой. */
const cut = (word: string): string[] => {
  const letters = [...word]
  const count = Math.ceil(letters.length / WORD_LETTERS_MAX)
  const edge = (index: number) => Math.round((index * letters.length) / count)
  return Array.from({ length: count }, (_, index) => letters.slice(edge(index), edge(index + 1)).join(''))
}

const layOut = (pieces: readonly Piece[], size: number, width: number, measure: MeasureLine): TextBlock => {
  const lines: string[] = []
  for (const { text, gap } of pieces) {
    const last = lines.length - 1
    const joined = last < 0 ? text : lines[last] + gap + text
    if (last >= 0 && measure(joined, size).width <= width) lines[last] = joined
    else lines.push(text)
  }

  const sizes = lines.map((line) => measure(line, size))
  const { ascent } = sizes[0]
  return {
    size,
    lines,
    width: Math.max(...sizes.map((line) => line.width)),
    height: ascent + (lines.length - 1) * WORD_LINE * size + sizes[lines.length - 1].descent,
    baseline: ascent,
  }
}
