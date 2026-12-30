import type { StagePoint } from '#src/engine/types'
import { ROOM } from '#src/views/constants'
import type { Rect } from '#src/views/types'

import { FACE_HEIGHT } from './constants'
import type { Size, Viewport } from './types'
import { clamp, frameAt, freeZone, isPortrait, lensFor } from './utils'
import { PEEK, WAVE_EASE, WAVE_OUT, WORD_FADE, WORD_ZONE } from './wave-constants'

/** Радиус, при котором круг закрывает весь экран. */
export const reachOf = ({ x, y }: StagePoint, { width, height }: Size): number =>
  Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + WAVE_OUT

/** Доля радиуса в момент `share` волны. */
export const waveShare = (share: number): number => share ** WAVE_EASE

/** Доля радиуса через `time` секунд после начала показа: круг открывается и закрывается обратно. */
export const peekShare = (time: number): number => PEEK.reach * Math.sin((Math.PI * time) / PEEK.time) ** 2

/** Сколько CSS-пикселей в метре у лица. */
export const faceScale = (viewport: Viewport, zoom: number): number => {
  const { width, height } = freeZone(viewport)
  return height / frameAt(zoom, width / height).height
}

/** Место названия: под подписью страницы и в стороне от панелей. На портретном экране — полоса над маской. */
export const wordZone = (viewport: Viewport, captionBottom: number): Rect => {
  const { insets } = viewport
  const { width, height } = freeZone(viewport)
  const { wide, portrait, margin, captionGap } = WORD_ZONE
  const gap = Math.max(margin.min, viewport.width * margin.share)
  const y = Math.max(insets.top, captionBottom + captionGap)
  return isPortrait(width / height)
    ? { x: insets.left + gap, y, width: width - 2 * gap, height: height * portrait.height }
    : { x: insets.left + gap, y, width: width * wide.width, height: insets.top + height * wide.bottom - y }
}

/**
 * Переводит место на экране в место на стене, метры; `y` у результата — низ. До близкого плана размер на экране
 * постоянный, поэтому на стене он меняется; ближе надпись стоит на месте, и её приближает камера.
 */
export const wallPlacer = (viewport: Viewport, zoom: number): ((place: Rect) => Rect) => {
  const { insets } = viewport
  const zone = freeZone(viewport)
  const frame = frameAt(Math.min(0, zoom), zone.width / zone.height)
  const { distance } = lensFor(frame.height)
  // Стена дальше лица, поэтому метр на ней занимает меньше места
  const metres = ((frame.height / zone.height) * (distance - ROOM.wallZ)) / distance
  const centerX = insets.left + zone.width * (0.5 + frame.shift)
  const centerY = insets.top + zone.height / 2

  return ({ x, y, width, height }) => ({
    x: (x - centerX) * metres,
    y: FACE_HEIGHT + frame.centerY - (y + height - centerY) * metres,
    width: width * metres,
    height: height * metres,
  })
}

/** Насколько видно надпись на стене. */
export const wordOpacity = (zoom: number): number => 1 - WORD_FADE.by * clamp(zoom / WORD_FADE.zoom, 0, 1)
