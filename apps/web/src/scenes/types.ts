import type { LightFrame } from '#src/views/types'

/** Что и откуда видит камера, метры. */
export type Frame = LightFrame & {
  /** Середина кадра относительно точки лица. */
  readonly centerY: number
  /** От камеры до лица. */
  readonly distance: number
}
