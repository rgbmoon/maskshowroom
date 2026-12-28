import { CAMERA_FOV, FRAME_MARGIN, FRAMED_BOX } from './constants'

/** Расстояние камеры от плоскости лица, с которого маска целиком видна в кадре с таким отношением сторон. */
export const cameraDistance = (aspect: number): number => {
  const { width, height, depth } = FRAMED_BOX
  const slope = Math.tan((CAMERA_FOV * Math.PI) / 360)
  // Ближняя к камере грань видна крупнее всего: по ней и считаем
  return depth + (FRAME_MARGIN * Math.max(height, width / aspect)) / (2 * slope)
}
