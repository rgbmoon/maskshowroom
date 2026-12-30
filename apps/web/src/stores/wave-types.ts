/** Как выглядит комната с маской: по этому красят всё вокруг неё. */
export type MaskLook = {
  readonly title: string
  readonly roomColor: string
}

/** Волна на экране: внутри круга цвета новой комнаты, снаружи — прежней. */
export type MaskWave = {
  /** Центр круга, CSS-пиксели от левого верхнего угла сцены. */
  readonly x: number
  readonly y: number
  readonly radius: number
  /** Цвета комнат, `#rrggbb`. */
  readonly from: string
  readonly to: string
}
