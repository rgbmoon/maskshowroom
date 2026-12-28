import type { ModelLink } from '@maskshowroom/contracts/models'

/** Выдаёт временные ссылки на файлы моделей. Реализация — под токеном `MODEL_LINKS`. */
export interface ModelLinks {
  create: (model: { sha256: string; sizeBytes: number }) => ModelLink
}

/** Текущее время в миллисекундах Unix. */
export type Clock = () => number

/** Миниатюра сцены или маска на прозрачном фоне. */
export type ImageKind = 'preview' | 'cutout'

export interface ImageFormat {
  contentType: string
  /** Первые байты файла. */
  signature: readonly number[]
  /** Наибольшая сторона в пикселях. */
  maxSide: number
  maxBytes: number
}

export interface NewModel {
  sha256: string
  sizeBytes: number
  roomColor: string
}

export interface SavedModel extends NewModel {
  id: string
}

export interface ModelImages {
  previewSha256: string | null
  cutoutSha256: string | null
}

/** Хэши файлов, которые принадлежат моделям. */
export interface ModelFiles {
  models: string[]
  images: string[]
}
