import { fitGamut, linearToOklab, oklabToOklch, oklchToHex } from './color'
import {
  HUE_BINS,
  HUE_SPREAD,
  ROOM_CHROMA_MAX,
  ROOM_LIGHTNESS,
  ROOM_NEUTRAL_CHROMA,
  ROOM_NEUTRAL_HUE,
  ROOM_NEUTRAL_LIMIT,
  VIVID_CHROMA,
  VIVID_MIN_SHARE,
} from './constants'
import type { ColorSample, Oklch, Triple } from './types'

interface LabSample extends Oklch {
  lab: Triple
  weight: number
}

/** Цвет комнаты по цветам поверхности: самый заметный цвет маски, приведённый к правилам дизайна. */
export const pickRoomColor = (samples: ColorSample[]): string => oklchToHex(limitRoomColor(pickMainColor(samples)))

/**
 * Самый заметный цвет: пик гистограммы тонов, где вес точки — площадь на насыщенность. Среднее по маске здесь не
 * годится: у тёмной маски с ярким узором оно серое.
 */
export const pickMainColor = (samples: ColorSample[]): Oklch => {
  const all = samples.map(({ color, weight }): LabSample => {
    const lab = linearToOklab(color)
    return { ...oklabToOklch(lab), lab, weight }
  })
  const vivid = all.filter(({ c }) => c >= VIVID_CHROMA)

  if (area(vivid) < VIVID_MIN_SHARE * area(all) || vivid.length === 0) {
    const mean = oklabToOklch(average(all, ({ weight }) => weight))
    return { ...mean, c: Math.min(mean.c, ROOM_NEUTRAL_CHROMA) }
  }

  const peak = findPeakHue(vivid)
  const near = vivid.filter(({ h }) => hueDistance(h, peak) <= HUE_SPREAD)

  return oklabToOklch(average(near, ({ weight, c }) => weight * c))
}

/** Ограничения дизайна: светлота вне середины шкалы, умеренная насыщенность, цвет внутри sRGB. */
export const limitRoomColor = ({ l, c, h }: Oklch): Oklch => {
  const { min, darkMax, lightMin, max } = ROOM_LIGHTNESS
  const inRange = Math.min(max, Math.max(min, l))
  const isBetween = inRange > darkMax && inRange < lightMin
  const nearest = inRange - darkMax <= lightMin - inRange ? darkMax : lightMin

  return fitGamut({
    l: isBetween ? nearest : inRange,
    c: c < ROOM_NEUTRAL_LIMIT ? ROOM_NEUTRAL_CHROMA : Math.min(c, ROOM_CHROMA_MAX),
    // У чисто серого тон — шум округления
    h: c < 0.001 ? ROOM_NEUTRAL_HUE : h,
  })
}

const area = (samples: LabSample[]): number => samples.reduce((sum, { weight }) => sum + weight, 0)

const average = (samples: LabSample[], weigh: (sample: LabSample) => number): Triple => {
  const sum: Triple = [0, 0, 0]
  let total = 0

  for (const sample of samples) {
    const weight = weigh(sample)
    total += weight
    for (let i = 0; i < 3; i++) sum[i] += sample.lab[i] * weight
  }

  return total > 0 ? [sum[0] / total, sum[1] / total, sum[2] / total] : [0, 0, 0]
}

const findPeakHue = (samples: LabSample[]): number => {
  const bins = new Array<number>(HUE_BINS).fill(0)
  for (const { h, c, weight } of samples) bins[Math.floor((h / 360) * HUE_BINS) % HUE_BINS] += weight * c

  // Соседи сглаживают пик: цвет на границе двух столбцов иначе проиграл бы более слабому
  const smooth = bins.map((value, i) => 2 * value + bins[(i + 1) % HUE_BINS] + bins[(i + HUE_BINS - 1) % HUE_BINS])

  return ((smooth.indexOf(Math.max(...smooth)) + 0.5) / HUE_BINS) * 360
}

const hueDistance = (a: number, b: number): number => {
  const difference = Math.abs(a - b) % 360
  return Math.min(difference, 360 - difference)
}
