import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'

import { Inject, Injectable } from '@nestjs/common'

import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'
import { DomainError } from '#src/domain-error'
import type { ModelLink, ModelLinkQuery } from '@maskshowroom/contracts/models'

import { CLOCK, LINK_KEY_INFO, LINK_STEP_MS } from './constants'
import type { Clock, ModelFile, ModelLinks, ModelVersions } from './types'

/** Выдаёт и проверяет временные ссылки: HMAC-SHA256 от хэша модели и срока. */
@Injectable()
export class SignedModelLinks implements ModelLinks {
  private readonly key: Uint8Array
  private readonly now: Clock

  constructor(@Inject(APP_CONFIG) { sessionSecret }: AppConfig, @Inject(CLOCK) now: Clock) {
    // Свой ключ из общего секрета: подпись cookie не подойдёт к ссылке, и наоборот
    this.key = new Uint8Array(hkdfSync('sha256', sessionSecret, '', LINK_KEY_INFO, 32))
    this.now = now
  }

  create({ sha256, sizeBytes }: ModelFile): ModelLink {
    const expiresMs = (Math.floor(this.now() / LINK_STEP_MS) + 2) * LINK_STEP_MS
    const expires = expiresMs / 1000

    return {
      url: `/api/models/${sha256}?expires=${expires}&signature=${this.sign(sha256, expires)}`,
      expiresAt: new Date(expiresMs).toISOString(),
      sizeBytes,
    }
  }

  createBoth({ lightSha256, lightSizeBytes, ...full }: ModelVersions): {
    model: ModelLink
    lightModel: ModelLink | null
  } {
    const hasLight = lightSha256 !== null && lightSizeBytes !== null

    return {
      model: this.create(full),
      lightModel: hasLight ? this.create({ sha256: lightSha256, sizeBytes: lightSizeBytes }) : null,
    }
  }

  /** Проверяет подпись, затем срок. Возвращает, сколько целых секунд ссылке осталось. */
  verify(sha256: string, { expires, signature }: ModelLinkQuery): number {
    const expected = Buffer.from(this.sign(sha256, expires))
    const actual = Buffer.from(signature)

    if (actual.byteLength !== expected.byteLength || !timingSafeEqual(actual, expected)) {
      throw new DomainError('link_invalid', 'The link is not valid')
    }

    const leftMs = expires * 1000 - this.now()

    if (leftMs <= 0) throw new DomainError('link_expired', 'The link has expired')

    return Math.floor(leftMs / 1000)
  }

  private sign(sha256: string, expires: number): string {
    return createHmac('sha256', this.key).update(`${sha256}.${expires}`).digest('base64url')
  }
}
