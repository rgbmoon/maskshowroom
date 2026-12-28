import type { Oklch, Triple } from './types'

const DEGREES = 180 / Math.PI

export const srgbToLinear = (value: number): number =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4

export const linearToSrgb = (value: number): number =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055

/** Матрицы — из определения OKLab, https://bottosson.github.io/posts/oklab/ */
export const linearToOklab = ([r, g, b]: Triple): Triple => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const oklabToLinear = ([lightness, a, b]: Triple): Triple => {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

export const oklabToOklch = ([l, a, b]: Triple): Oklch => ({
  l,
  c: Math.hypot(a, b),
  h: (Math.atan2(b, a) * DEGREES + 360) % 360,
})

const oklchToLinear = ({ l, c, h }: Oklch): Triple =>
  oklabToLinear([l, c * Math.cos(h / DEGREES), c * Math.sin(h / DEGREES)])

const GAMUT_STEPS = 20
const GAMUT_TOLERANCE = 1e-4

const isInGamut = (color: Oklch): boolean =>
  oklchToLinear(color).every((value) => value >= -GAMUT_TOLERANCE && value <= 1 + GAMUT_TOLERANCE)

/** Приводит цвет к sRGB: светлота и тон остаются, уменьшается только насыщенность. */
export const fitGamut = (color: Oklch): Oklch => {
  if (isInGamut(color)) return color

  let inside = 0
  let outside = color.c
  for (let i = 0; i < GAMUT_STEPS; i++) {
    const c = (inside + outside) / 2
    if (isInGamut({ ...color, c })) inside = c
    else outside = c
  }

  return { ...color, c: inside }
}

/** `#rrggbb` строчными. */
export const oklchToHex = (color: Oklch): string =>
  `#${oklchToLinear(color)
    .map((value) => Math.round(linearToSrgb(Math.min(1, Math.max(0, value))) * 255))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`
