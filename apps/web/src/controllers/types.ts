import type { Insets } from '#src/stores/view-constants'

/** Что видно в зоне, свободной от интерфейса; метры у лица. */
export type Frame = {
  readonly height: number
  /** Середина кадра по высоте относительно точки лица. */
  readonly centerY: number
  /** Сдвиг лица вправо, доля ширины. */
  readonly shift: number
  /** Насколько кадр отошёл от близкого плана к общему, от 0 до 1. */
  readonly fullShare: number
}

/** Величина в движении: значение и скорость в секунду. */
export type Motion = {
  readonly value: number
  readonly velocity: number
}

export type Size = {
  readonly width: number
  readonly height: number
}

/** Канвас и занятые интерфейсом полосы, CSS-пиксели. */
export type Viewport = Size & { readonly insets: Insets }
