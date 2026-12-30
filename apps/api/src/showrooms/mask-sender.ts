import { buffer } from 'node:stream/consumers'

import type { ModelStorage } from '#src/storage/types'
import type { MaskFileKind } from '@maskshowroom/contracts/models'

import type { ShowroomsRepository } from './showrooms.repository'
import type { SiteClient } from './site-client'
import type { MaskFiles, SendResult, ShowroomRow } from './types'

/**
 * Передаёт маски этого сайта другому: названия, посадку и уже готовые файлы. Файлы, которые там есть, не шлёт заново, а
 * чужие маски не трогает: удаляют их в панели того сайта.
 */
export class MaskSender {
  private readonly repository: Pick<ShowroomsRepository, 'list'>
  private readonly files: MaskFiles
  private readonly site: SiteClient

  constructor(repository: Pick<ShowroomsRepository, 'list'>, files: MaskFiles, site: SiteClient) {
    this.repository = repository
    this.files = files
    this.site = site
  }

  /** `onSent` вызывается после каждой маски: оборвалось посередине — видно, что уже на сайте. */
  async run(onSent: (result: SendResult) => void): Promise<{ onlyThere: string[] }> {
    const rows = await this.repository.list()
    const { items: before } = await this.site.listShowrooms()

    // Старые первыми: оборванная отправка не оставит новые маски без прежних
    for (const row of rows.toReversed()) {
      const previous = before.find(({ id }) => id === row.id)
      const { modelId, sentFiles } = await this.sendModel(row)
      const { updatedAt } = await this.site.putShowroom(row.id, {
        title: row.title,
        modelId,
        fit: row.fit,
        createdAt: row.createdAt.toISOString(),
      })
      const isSame = previous?.updatedAt === updatedAt && sentFiles === 0

      onSent({ title: row.title, status: previous ? (isSame ? 'unchanged' : 'updated') : 'added' })
    }

    const known = new Set(rows.map(({ id }) => id))

    return { onlyThere: before.filter(({ id }) => !known.has(id)).map(({ title }) => title) }
  }

  private async sendModel(row: ShowroomRow): Promise<{ modelId: string; sentFiles: number }> {
    const files = { model: row.sha256, light: row.lightSha256, preview: row.previewSha256, cutout: row.cutoutSha256 }
    const model = { files, roomColor: row.roomColor, report: row.report }
    const first = await this.site.importModel(model)

    if (first.status === 'saved') return { modelId: first.id, sentFiles: 0 }

    // По одному: две большие модели сразу сервер не примет
    for (const kind of first.files) {
      const sha256 = files[kind]
      if (sha256) await this.site.sendFile({ kind, sha256 }, await this.read(kind, sha256, row.title))
    }

    const second = await this.site.importModel(model)

    if (second.status !== 'saved') throw new Error(`The site did not keep the files of "${row.title}"`)

    return { modelId: second.id, sentFiles: first.files.length }
  }

  private async read(kind: MaskFileKind, sha256: string, title: string): Promise<Uint8Array> {
    const storage: ModelStorage = kind === 'model' || kind === 'light' ? this.files.models : this.files.images
    const file = await storage.open(sha256)

    if (!file) throw new Error(`A file of "${title}" is missing on this computer. Upload the mask again`)

    return buffer(file.stream)
  }
}
