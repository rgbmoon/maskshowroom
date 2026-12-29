import { describe, expect, it } from 'vitest'

import { NEUTRAL_ROOM_COLOR, WALL_LIGHT_LIFT } from '#src/utils/constants'
import { contrastRatio, hexToOklch, oklchToHex } from '#src/utils/oklch'
import { createPalette } from '#src/utils/palette'

/** Все тона, которые разрешает дизайн: два отрезка светлоты, насыщенность до 0,135, полный круг. */
const ROOM_COLORS = [0.46, 0.48, 0.5, 0.51, 0.62, 0.66, 0.7, 0.74, 0.78].flatMap((l) =>
  [0.012, 0.04, 0.09, 0.135].flatMap((c) => Array.from({ length: 36 }, (_, i) => oklchToHex({ l, c, h: i * 10 })))
)

const hueDistance = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

describe('OKLCH', () => {
  // Опорные значения — из определения OKLab
  it.each([
    { hex: '#ffffff', l: 1, c: 0, h: null },
    { hex: '#000000', l: 0, c: 0, h: null },
    { hex: '#ff0000', l: 0.628, c: 0.2577, h: 29.23 },
    { hex: '#00ff00', l: 0.8664, c: 0.2948, h: 142.5 },
    { hex: '#0000ff', l: 0.452, c: 0.3132, h: 264.05 },
  ])('converts $hex both ways', ({ hex, l, c, h }) => {
    const color = hexToOklch(hex)

    expect(color.l).toBeCloseTo(l, 3)
    expect(color.c).toBeCloseTo(c, 3)
    if (h !== null) expect(color.h).toBeCloseTo(h, 1)
    expect(oklchToHex(color)).toBe(hex)
  })

  it('gives up chroma, not lightness or hue, for a color outside sRGB', () => {
    const { l, c, h } = hexToOklch(oklchToHex({ l: 0.7, c: 0.4, h: 200 }))

    expect(l).toBeCloseTo(0.7, 2)
    expect(hueDistance(h, 200)).toBeLessThan(1)
    expect(c).toBeGreaterThan(0.1)
    expect(c).toBeLessThan(0.2)
  })

  it('measures the contrast as WCAG does', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
  })
})

describe('createPalette', () => {
  it('starts from the neutral tone of the design', () => {
    expect(NEUTRAL_ROOM_COLOR).toBe(oklchToHex({ l: 0.75, c: 0.012, h: 95 }))
  })

  it.each([
    { name: 'light', l: 0.7, word: 0.835 },
    { name: 'dark', l: 0.5, word: 0.68 },
  ])('derives every role of a $name room from its tone', ({ l, word }) => {
    const roomColor = oklchToHex({ l, c: 0.08, h: 40 })

    const palette = createPalette(roomColor)

    expect(palette.wall).toBe(roomColor)
    for (const [role, lightness, chroma] of [
      ['lit', l + 0.045, 0.0864],
      ['figure', l + 0.045, 0.0576],
      ['word', word, 0.0544],
      ['ink', 0.22, 0.04],
      ['ink2', 0.3, 0.044],
      ['pale', 0.95, 0.02],
      ['ambient', 0.8, 0.072],
      ['surroundings', l * 0.6, 0.08],
    ] as const) {
      const color = hexToOklch(palette[role])
      expect(color.l, role).toBeCloseTo(lightness, 2)
      expect(Math.abs(color.c - chroma), role).toBeLessThan(0.004)
      expect(hueDistance(color.h, 40), role).toBeLessThan(4)
    }
  })

  it('caps the chroma of the controls and the ambient light', () => {
    const palette = createPalette(oklchToHex({ l: 0.7, c: 0.135, h: 40 }))

    expect(hexToOklch(palette.ink).c).toBeCloseTo(0.055, 2)
    expect(hexToOklch(palette.pale).c).toBeCloseTo(0.03, 2)
    expect(hexToOklch(palette.ambient).c).toBeCloseTo(0.09, 2)
  })

  it('keeps the text readable in every room the design allows', () => {
    for (const roomColor of ROOM_COLORS) {
      const { wall, ink, pale, text } = createPalette(roomColor)
      expect(contrastRatio(pale, ink), roomColor).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(text, wall), roomColor).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps the light text readable where the lamp makes the wall brighter', () => {
    // При светлоте 0,51 здесь не хватает уже и белого текста
    const darkRooms = ROOM_COLORS.filter((roomColor) => hexToOklch(roomColor).l < 0.503)
    expect(darkRooms.length).toBeGreaterThan(0)

    for (const roomColor of darkRooms) {
      const { l, c, h } = hexToOklch(roomColor)
      const brightest = oklchToHex({ l: l * WALL_LIGHT_LIFT, c: c * WALL_LIGHT_LIFT, h })
      expect(contrastRatio(createPalette(roomColor).text, brightest), roomColor).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps the hue of every role in every room', () => {
    for (const roomColor of ROOM_COLORS) {
      const { h, c } = hexToOklch(roomColor)
      // У почти серого цвета тон теряется в округлении до 8 бит
      if (c < 0.03) continue
      const { lit, figure, word, ambient } = createPalette(roomColor)
      for (const color of [lit, figure, word, ambient]) expect(hueDistance(hexToOklch(color).h, h)).toBeLessThan(5)
    }
  })
})
