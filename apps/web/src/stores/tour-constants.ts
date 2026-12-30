import { PLAN_ZOOM } from './view-constants'

/** Шаги тура по порядку показа: повернуть, приблизить, отойти, сменить маску. */
export const TOUR_STEP = { turn: 'turn', closer: 'closer', back: 'back', swap: 'swap' } as const

export type TourStep = (typeof TOUR_STEP)[keyof typeof TOUR_STEP]

/** `praise` — шаг только что сделан, `farewell` — сделаны все. */
export const TOUR_PHASE = { off: 'off', step: 'step', praise: 'praise', farewell: 'farewell' } as const

export type TourPhase = (typeof TOUR_PHASE)[keyof typeof TOUR_PHASE]

/** Сколько надо сделать самому, чтобы шаг засчитался: радианы и единицы масштаба. */
export const TOUR_GOAL = { turn: 0.35, zoom: 0.08 } as const

/** Показ на фигуре занимает две трети своего круга, остальное — пауза. На это же рассчитаны кадры в tour.module.css. */
export const DEMO_SHARE = 2 / 3

/** Длительность показа, мс, и его размах. Смену маски показывают ряд и круг на сцене, а не фигура. */
export const TOUR_DEMO = {
  turn: { duration: 2600, angle: 0.5 },
  closer: { duration: 2200, zoom: 0.5 },
  /** Доля пути до общего плана. */
  back: { duration: 2600, share: 0.75 },
} as const

/** Масштаб в момент `share` показа, от 0 до 1. В начале и в конце — исходный. */
export const demoZoom = (step: 'closer' | 'back', from: number, share: number): number => {
  const swing = Math.sin(Math.PI * share) ** 2
  return step === 'closer'
    ? from + TOUR_DEMO.closer.zoom * swing
    : from + (PLAN_ZOOM.full - from) * TOUR_DEMO.back.share * swing
}

/** Под этими именами браузер помнит выбор посетителя. */
export const TOUR_MEMORY = { seen: 'maskshowroom.tour', singleKeys: 'maskshowroom.keys' } as const
