import type { ModelVersions } from '#src/models/types'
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
