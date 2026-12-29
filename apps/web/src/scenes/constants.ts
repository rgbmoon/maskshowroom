/** Высота лица над полом, метры. На неё встают маска, свет и камера. */
export const FACE_HEIGHT = 1.616

/** Стартовый поворот маски вокруг вертикали, радианы: она смотрит к свету, и в тени видны оба глаза. */
export const MASK_TURN = -0.34

/** Вертикальный угол обзора, градусы: узкий, чтобы вблизи не искажать пропорции маски. */
export const CAMERA_FOV = 22
export const CAMERA_NEAR = 0.1
export const CAMERA_FAR = 20

/** Соотношение сторон, ниже которого экран считается портретным. */
export const PORTRAIT_ASPECT = 0.95

/** Верх головы над точкой лица, метры. */
export const HEAD_TOP = 0.13

/** Близкий план, метры у маски: высота кадра и воздух над головой. */
export const WIDE_FRAME = { height: 0.76, air: 0.13 } as const
/** На портретном экране высоту задаёт ширина `width`, но в пределах от `minHeight` до `maxHeight`. */
export const PORTRAIT_FRAME = { width: 0.6, minHeight: 0.86, maxHeight: 1.12, air: 0.24 } as const
