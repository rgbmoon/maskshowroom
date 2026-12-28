/** Шоурум вместе с данными его модели. */
export interface ShowroomRow {
  id: string
  title: string
  modelId: string
  createdAt: Date
  updatedAt: Date
  sha256: string
  sizeBytes: number
  previewSha256: string | null
  roomColor: string
}
