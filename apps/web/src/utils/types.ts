/** Цвет в OKLCH: светлота от 0 до 1, насыщенность и тон в градусах от 0 до 360. */
export type Oklch = {
  readonly l: number
  readonly c: number
  readonly h: number
}

/** Красный, зелёный и синий в линейном sRGB. */
export type LinearRgb = readonly [number, number, number]

/** Цвета вокруг маски, `#rrggbb`. Все одного тона с ней. */
export type Palette = {
  /** Стена и пол. */
  readonly wall: string
  /** Стена под светом: плитки каталога. */
  readonly lit: string
  /** Одежда фигуры. */
  readonly figure: string
  /** Название на стене. */
  readonly word: string
  /** Плашки управления и тёмный текст. */
  readonly ink: string
  /** Плашка под указателем. */
  readonly ink2: string
  /** Текст на плашках. */
  readonly pale: string
  /** Подписи прямо на стене. */
  readonly text: string
  /** Рассеянный свет комнаты. */
  readonly ambient: string
  /** Комната в отражениях на лаке: темнее стены, чтобы блики выделялись. */
  readonly surroundings: string
}
