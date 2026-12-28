import type { FitCorrection } from './types'

/** Габариты, в которые вписывается маска, метры. */
export const MASK_WIDTH = 0.26
export const MASK_HEIGHT = 0.24

/** Середина маски по высоте относительно глаз, метры. */
export const MASK_CENTER_Y = -0.02

/** Посадка без поправок. */
export const NO_CORRECTION: FitCorrection = { scale: 1, offset: [0, 0, 0], rotation: [0, 0, 0] }
