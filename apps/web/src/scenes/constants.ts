export const BACKGROUND_COLOR = '#e9e6e1'

/** Вертикальный угол обзора, градусы: узкий, чтобы вблизи не искажать пропорции маски. */
export const CAMERA_FOV = 28
export const CAMERA_NEAR = 0.05
export const CAMERA_FAR = 10

/** Объём, который камера держит в кадре, метры. Стоит на плоскости лица; глубина — с запасом на нос и рога. */
export const FRAMED_BOX = { width: 0.26, height: 0.24, depth: 0.2, centerY: -0.02 } as const

/** Во сколько раз кадр просторнее объёма. */
export const FRAME_MARGIN = 1.3
