import { Injectable } from '@nestjs/common'

import type { ModelLink } from '@maskshowroom/contracts/models'

import type { ModelLinks } from './types'

/** Временная замена: ссылка верна по форме, но уже истекла. Настоящую подпись добавит задача про выдачу моделей. */
@Injectable()
export class StubModelLinks implements ModelLinks {
  create({ sha256, sizeBytes }: { sha256: string; sizeBytes: number }): ModelLink {
    return {
      url: `/api/models/${sha256}?expires=0&signature=${'0'.repeat(43)}`,
      expiresAt: new Date(0).toISOString(),
      sizeBytes,
    }
  }
}
