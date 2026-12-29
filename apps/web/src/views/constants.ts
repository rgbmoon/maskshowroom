import type { FitCorrection } from './types'

/** Габариты, в которые вписывается маска, метры. */
export const MASK_WIDTH = 0.26
export const MASK_HEIGHT = 0.24

/** Середина маски по высоте относительно глаз, метры. */
export const MASK_CENTER_Y = -0.02

/** Посадка без поправок. */
export const NO_CORRECTION: FitCorrection = { scale: 1, offset: [0, 0, 0], rotation: [0, 0, 0] }

/** Циклорама: пол, стена и скругление между ними, метры. Пол и стена уходят далеко за любой кадр. */
export const ROOM = { width: 16, height: 6, floorFront: 8, wallZ: -0.8, cornerRadius: 0.5 } as const

/** На сколько полос делится скругление. */
export const ROOM_CORNER_STEPS = 24

/**
 * Наклон нормалей пола от вертикали стены, радианы; у честного пола было бы π/2. Свет идёт низко, и честный пол
 * получился бы почти чёрным.
 */
export const FLOOR_NORMAL_ANGLE = 0.87

/** Боковой свет. Положения — относительно точки лица, метры. */
export const KEY_LIGHT = {
  intensity: 3.75,
  angle: 0.52,
  penumbra: 0.7,
  wide: { position: [-2.9, -0.836, 4.2], target: [0.1, -0.236, -0.3] },
  portrait: { position: [-1.35, -1.496, 4.5], target: [0.05, -0.286, -0.3] },
} as const

/** Мягкий свет с другой стороны, чтобы теневая щека не проваливалась. */
export const FILL_LIGHT = { intensity: 0.2, position: [4, 2.6, 1.4] } as const

export const AMBIENT_INTENSITY = 0.72

export const SHADOW = { near: 1.5, far: 9, radius: 2.2, bias: -0.00015, normalBias: 0.006 } as const
export const SHADOW_MAP_SIZE = 4096
/** На телефоне и планшете: карта в четыре раза меньше. */
export const SHADOW_MAP_SIZE_TOUCH = 2048

/** Половина угла, который охватывает карта тени, радианы: постоянная часть и прибавка на метр высоты кадра. */
export const SHADOW_ANGLE = { base: 0.13, perMeter: 0.1 } as const

/** Светлые полосы в отражениях: яркость, ширина, высота и место вокруг маски, метры. */
export const SOFTBOXES = [
  // Длинный слева, узкий справа, полоса сверху
  { brightness: 4, size: [0.5, 3.6], position: [-2.4, 0.4, 1.8] },
  { brightness: 2, size: [0.25, 2.6], position: [2.6, 0.2, 0.9] },
  { brightness: 1.6, size: [2.8, 0.45], position: [0, 2.6, 1.2] },
] as const
