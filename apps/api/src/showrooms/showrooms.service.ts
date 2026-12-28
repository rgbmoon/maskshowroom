import { Inject, Injectable } from '@nestjs/common'

import { DomainError } from '#src/domain-error'
import { MODEL_LINKS } from '#src/models/constants'
import type { ModelLinks } from '#src/models/types'
import type {
  AdminShowroom,
  AdminShowroomList,
  AdminShowroomSummary,
  CreateShowroomRequest,
  Showroom,
  ShowroomList,
  ShowroomSummary,
  UpdateShowroomRequest,
} from '@maskshowroom/contracts/showrooms'

import { ShowroomsRepository } from './showrooms.repository'
import type { ShowroomRow } from './types'

/** Каталог для посетителя и управление шоурумами. */
@Injectable()
export class ShowroomsService {
  private readonly repository: ShowroomsRepository
  private readonly links: ModelLinks

  constructor(@Inject(ShowroomsRepository) repository: ShowroomsRepository, @Inject(MODEL_LINKS) links: ModelLinks) {
    this.repository = repository
    this.links = links
  }

  async list(): Promise<ShowroomList> {
    const rows = await this.repository.list()

    return { items: rows.map((row) => this.toSummary(row)) }
  }

  async get(id: string): Promise<Showroom> {
    const row = await this.find(id)

    return { ...this.toSummary(row), model: this.links.create(row), fit: row.fit }
  }

  async listForAdmin(): Promise<AdminShowroomList> {
    const rows = await this.repository.list()

    return { items: rows.map((row) => this.toAdminSummary(row)) }
  }

  async getForAdmin(id: string): Promise<AdminShowroom> {
    const row = await this.find(id)

    return { ...this.toAdminSummary(row), model: this.links.create(row), fit: row.fit }
  }

  async create(request: CreateShowroomRequest): Promise<AdminShowroom> {
    return this.getForAdmin(await this.repository.create(request))
  }

  async update(id: string, changes: UpdateShowroomRequest): Promise<AdminShowroom> {
    if (!(await this.repository.update(id, changes))) throw this.notFound()

    return this.getForAdmin(id)
  }

  async delete(id: string): Promise<void> {
    if (!(await this.repository.delete(id))) throw this.notFound()
  }

  private async find(id: string): Promise<ShowroomRow> {
    const row = await this.repository.findById(id)

    if (!row) throw this.notFound()

    return row
  }

  private notFound(): DomainError {
    return new DomainError('not_found', 'Showroom not found')
  }

  private toSummary({ id, title, previewSha256, cutoutSha256, roomColor }: ShowroomRow): ShowroomSummary {
    return {
      id,
      title,
      previewUrl: this.toImageUrl(previewSha256),
      cutoutUrl: this.toImageUrl(cutoutSha256),
      roomColor,
    }
  }

  private toImageUrl(sha256: string | null): string | null {
    return sha256 === null ? null : `/api/previews/${sha256}`
  }

  private toAdminSummary(row: ShowroomRow): AdminShowroomSummary {
    return {
      ...this.toSummary(row),
      modelId: row.modelId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }
}
