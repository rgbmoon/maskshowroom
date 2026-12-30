import type { ModelLink, ModelReport } from '@maskshowroom/contracts/models'

/** Выдаёт временные ссылки на файлы моделей. Реализация — под токеном `MODEL_LINKS`. */
export interface ModelLinks {
  /** На полную версию и на лёгкую, если она есть. */
  createBoth: (model: ModelVersions) => { model: ModelLink; lightModel: ModelLink | null }
}

export interface ModelFile {
  sha256: string
  sizeBytes: number
}

/** Файлы одной модели. Лёгкой версии может не быть. */
export interface ModelVersions extends ModelFile {
  lightSha256: string | null
  lightSizeBytes: number | null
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

export interface NewModel extends ModelVersions {
  roomColor: string
  report: ModelReport | null
}

export interface SavedModel extends NewModel {
  id: string
}

export interface ModelImages {
  previewSha256: string | null
  cutoutSha256: string | null
}

/** Модель другого сайта: приходит сразу с картинками. */
export interface ImportedModelRow extends NewModel, ModelImages {}

/** Хэши файлов, которые принадлежат моделям. */
export interface ModelFiles {
  models: string[]
  images: string[]
}
