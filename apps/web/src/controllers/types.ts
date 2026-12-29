import type { StagePoint } from '#src/engine/types'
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

/** Пружина с перелётом: жёсткость, 1/с, и затухание — у единицы перелёта уже нет. */
export type SpringRate = {
  readonly stiffness: number
  readonly damping: number
}

/** Куда скорость поворота, рад/с, и ускорение, рад/с², уводят часть тела. */
export type WavePull = {
  readonly speed: number
  readonly acceleration?: number
  readonly limit: number
}

/** Что на экране сейчас, а не цели вида: за этим движется тело фигуры. */
export type StageView = {
  /** Поворот стоп, радианы. */
  readonly turn: number
  readonly zoom: number
  /** Где на сцене лицо. */
  readonly face: StagePoint
  /** Высота сцены, CSS-пиксели. */
  readonly height: number
}

/** Куда повернуть и наклонить голову, радианы, и как быстро, 1/с. */
export type Aim = {
  readonly yaw: number
  readonly nod: number
  readonly rate: number
}

export type Size = {
  readonly width: number
  readonly height: number
}

/** Канвас и занятые интерфейсом полосы, CSS-пиксели. */
export type Viewport = Size & { readonly insets: Insets }
