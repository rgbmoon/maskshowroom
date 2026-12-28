import { MASK_CENTER_Y, MASK_HEIGHT, MASK_WIDTH } from '#src/views/constants'

export const BACKGROUND_COLOR = '#e9e6e1'

/** Вертикальный угол обзора, градусы: узкий, чтобы вблизи не искажать пропорции маски. */
export const CAMERA_FOV = 28
export const CAMERA_NEAR = 0.05
export const CAMERA_FAR = 10

/** Объём, который камера держит в кадре, метры: габариты посадки и глубина с запасом на нос и рога. */
export const FRAMED_BOX = { width: MASK_WIDTH, height: MASK_HEIGHT, depth: 0.2, centerY: MASK_CENTER_Y } as const

/** Во сколько раз кадр просторнее объёма. */
export const FRAME_MARGIN = 1.3
