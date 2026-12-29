import { GAMUT_STEPS, GAMUT_TOLERANCE } from './constants'
import type { LinearRgb, Oklch } from './types'

const DEGREES = 180 / Math.PI

// Матрицы — из определения OKLab, https://bottosson.github.io/posts/oklab/

/** Разбирает `#rrggbb`. */
export const hexToOklch = (hex: string): Oklch => {
  const [red, green, blue] = hexToLinear(hex)
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)

  const l = 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short
  const b = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short
  return { l, c: Math.hypot(a, b), h: (Math.atan2(b, a) * DEGREES + 360) % 360 }
}

/** Отдаёт `#rrggbb`. Цвет вне sRGB теряет насыщенность: обрезка каналов сдвинула бы тон и светлоту. */
export const oklchToHex = (color: Oklch): string => {
  const { l, h } = color
  if (isInGamut(oklchToLinear(color))) return linearToHex(oklchToLinear(color))

  let [inside, outside] = [0, color.c]
  for (let i = 0; i < GAMUT_STEPS; i++) {
    const c = (inside + outside) / 2
    if (isInGamut(oklchToLinear({ l, c, h }))) inside = c
    else outside = c
  }
  return linearToHex(oklchToLinear({ l, c: inside, h }))
}

/** Контраст двух цветов по WCAG, от 1 до 21. */
export const contrastRatio = (first: string, second: string): number => {
  const [one, other] = [luminance(first), luminance(second)]
  return (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05)
}

const luminance = (hex: string): number => {
  const [red, green, blue] = hexToLinear(hex)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const oklchToLinear = ({ l, c, h }: Oklch): LinearRgb => {
  const [a, b] = [c * Math.cos(h / DEGREES), c * Math.sin(h / DEGREES)]
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3

  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ]
}

const isInGamut = (color: LinearRgb): boolean =>
  color.every((channel) => channel >= -GAMUT_TOLERANCE && channel <= 1 + GAMUT_TOLERANCE)

const hexToLinear = (hex: string): LinearRgb => {
  const value = Number.parseInt(hex.slice(1), 16)
  return [byteToLinear(value >> 16), byteToLinear((value >> 8) & 255), byteToLinear(value & 255)]
}

const byteToLinear = (byte: number): number => {
  const channel = byte / 255
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

const linearToHex = (color: LinearRgb): string => `#${color.map(linearToByte).join('')}`

const linearToByte = (value: number): string => {
  const channel = value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055
  return Math.round(Math.min(1, Math.max(0, channel)) * 255)
    .toString(16)
    .padStart(2, '0')
}
