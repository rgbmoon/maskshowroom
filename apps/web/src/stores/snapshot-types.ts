import type { MaskContent } from './types'

/** Снимки маски, готовые к отправке. */
export type MaskPictures = {
  /** Маска на фигуре, видны голова и плечи. */
  readonly preview: Blob
  /** Одна маска на прозрачном фоне. */
  readonly cutout: Blob
}

/** Какую маску снять: всегда полную версию, что бы ни стояло на сцене. */
export type SnapshotRequest = MaskContent

/** `no_3d` — сцена в этом браузере не работает, `preview` — маска или фигура не загрузились. */
export type SnapshotProblem = 'no_3d' | 'preview'

export type SnapshotResult = { readonly pictures: MaskPictures } | { readonly problem: SnapshotProblem }
