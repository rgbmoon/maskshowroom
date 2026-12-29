import { DARK_TEXT_LIGHTNESS, TEXT_CONTRAST, WALL_LIGHT_LIFT } from './constants'
import { contrastRatio, hexToOklch, oklchToHex } from './oklch'
import type { Palette } from './types'

/** Все цвета вокруг маски по цвету комнаты, `#rrggbb`. Ограничения дизайна к нему уже применил сервер. */
export const createPalette = (roomColor: string): Palette => {
  const { l, c, h } = hexToOklch(roomColor)
  const colorOf = (lightness: number, chroma: number): string => oklchToHex({ l: lightness, c: chroma, h })

  const isLight = l >= DARK_TEXT_LIGHTNESS
  const ink = { l: 0.22, c: Math.min(0.055, c * 0.5) }
  const pale = { l: 0.95, c: Math.min(0.03, c * 0.25) }

  // Светлому тексту труднее всего там, где стена под лампой светлее всего, тёмному — на самом цвете стены
  const wallBehindText = isLight ? roomColor : colorOf(l * WALL_LIGHT_LIFT, c * WALL_LIGHT_LIFT)

  /** У границ разрешённой светлоты обычным цветам не хватает контраста: сдвигаем светлоту, пока не хватит. */
  const readableOnWall = (): string => {
    const { l: start, c: chroma } = isLight ? ink : pale
    let lightness = start
    let color = colorOf(lightness, chroma)
    while (contrastRatio(color, wallBehindText) < TEXT_CONTRAST && lightness > 0 && lightness < 1) {
      lightness += isLight ? -0.01 : 0.01
      color = colorOf(lightness, chroma)
    }
    return color
  }

  return {
    wall: roomColor,
    lit: colorOf(l + 0.045, c * 1.08),
    figure: colorOf(l + 0.045, c * 0.72),
    word: colorOf(l + (isLight ? 0.135 : 0.18), c * 0.68),
    ink: colorOf(ink.l, ink.c),
    ink2: colorOf(0.3, Math.min(0.065, c * 0.55)),
    pale: colorOf(pale.l, pale.c),
    text: readableOnWall(),
    ambient: colorOf(0.8, Math.min(0.09, c * 0.9)),
    surroundings: colorOf(l * 0.6, c),
  }
}
