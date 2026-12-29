import type { JSONDocument, Texture } from '@gltf-transform/core'

import type { ModelReport } from '@maskshowroom/contracts/models'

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
  /** Версия для телефона. `null`, если она не нужна или не получилась: причина — в отчёте. */
  light: Uint8Array | null
  /** Цвет комнаты, `#rrggbb`. */
  roomColor: string
  report: ModelReport
}

/** Лёгкая версия вместе с её строкой отчёта. */
export interface LightModel {
  glb: Uint8Array | null
  report: ModelReport['light']
}

export interface TextureOptions {
  /** Какие текстуры пережать; без поля — все. */
  textures?: Texture[]
  /** Наибольшая сторона результата в пикселях. */
  maxSide: number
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

/** Свойство вершин, по которому на глаз видна разница: нормаль, цвет или развёртка. */
export interface VertexAttribute {
  kind: 'NORMAL' | 'COLOR' | 'TEXCOORD'
  values: Float32Array<ArrayBuffer>
  /** Сколько чисел у вершины. */
  size: number
  /** Важность каждого числа рядом с положением вершины. */
  weight: number
}

/** Сетка и пределы для упрощения. Без `attributes` важна только форма: вершины одной точки сшиваются. */
export interface SimplifyTask {
  indices: Uint32Array<ArrayBuffer>
  position: Float32Array
  attributes: VertexAttribute[]
  /** Единица у вершин на стыке с соседней частью: их двигать нельзя. */
  joints: Uint8Array
  /** Сколько треугольников нужно и сколько ещё терпимо. */
  target: number
  accepted: number
  /** Наибольшее отклонение в долях габарита сетки. */
  tolerance: number
}

/** Сетка без свойств: только точки и треугольники. */
export interface BareShape {
  position: Float32Array<ArrayBuffer>
  indices: Uint32Array<ArrayBuffer>
}

export interface SimplifiedMesh {
  /** Оставшиеся треугольники: номера прежних вершин. */
  indices: Uint32Array<ArrayBuffer>
  /** Новые нормали всех прежних вершин; `null` — нормали не менялись. */
  normal: VertexAttribute['values'] | null
}
