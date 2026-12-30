import type { ModelVersions } from '#src/models/types'
import type { ModelStorage } from '#src/storage/types'
import type { MaskFit, ModelReport } from '@maskshowroom/contracts/models'

/** Шоурум вместе с данными его модели. */
export interface ShowroomRow extends ModelVersions {
  id: string
  title: string
  modelId: string
  createdAt: Date
  updatedAt: Date
  previewSha256: string | null
  cutoutSha256: string | null
  roomColor: string
  report: ModelReport | null
  fit: MaskFit
}

/** Где лежат файлы масок на этом компьютере. */
export interface MaskFiles {
  models: ModelStorage
  images: ModelStorage
}

/** Что стало с маской на другом сайте. */
export interface SendResult {
  title: string
  status: 'added' | 'updated' | 'unchanged'
}
