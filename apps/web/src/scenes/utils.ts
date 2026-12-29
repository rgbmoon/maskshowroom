import { CAMERA_FOV, HEAD_TOP, PORTRAIT_ASPECT, PORTRAIT_FRAME, WIDE_FRAME } from './constants'
import type { Frame } from './types'

/** Близкий план для экрана с таким соотношением сторон. */
export const closeFrame = (aspect: number): Frame => {
  const isPortrait = aspect < PORTRAIT_ASPECT
  const { width, minHeight, maxHeight } = PORTRAIT_FRAME
  const height = isPortrait ? Math.min(maxHeight, Math.max(minHeight, width / aspect)) : WIDE_FRAME.height
  const { air } = isPortrait ? PORTRAIT_FRAME : WIDE_FRAME

  return {
    isPortrait,
    height,
    centerY: HEAD_TOP + air - height / 2,
    distance: height / (2 * Math.tan((CAMERA_FOV * Math.PI) / 360)),
  }
}
