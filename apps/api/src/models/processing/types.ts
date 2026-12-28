import type { JSONDocument } from '@gltf-transform/core'

/** Пределы загрузки действуют на файл автора. Собственный результат проверяется без них: сжатие добавляет узлы. */
export interface CheckOptions {
  limits: boolean
}

/** Содержимое GLB до проверки: `json` ещё не проверен. */
export interface GlbContent {
  json: unknown
  bin: Uint8Array | undefined
}

/** Проверенная модель: в JSON только известные поля, в `resources` — все её буферы и картинки. */
export type ParsedModel = JSONDocument

export interface ProcessedModel {
  glb: Uint8Array
  /** Цвет комнаты, `#rrggbb`. */
  roomColor: string
}

/** Три канала: линейный RGB, sRGB от 0 до 1 или OKLab. */
export type Triple = [number, number, number]

/** Цвет поверхности в линейном RGB и площадь, которую он занимает. */
export interface ColorSample {
  color: Triple
  weight: number
}

export interface Oklch {
  l: number
  c: number
  /** Градусы, от 0 до 360. */
  h: number
}
