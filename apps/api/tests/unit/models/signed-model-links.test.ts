import { createHmac } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import type { AppConfig } from '#src/config/types'
import { SignedModelLinks } from '#src/models/signed-model-links'
import { modelLinkQuerySchema } from '@maskshowroom/contracts/models'
import type { ModelLink } from '@maskshowroom/contracts/models'

const HOUR_MS = 60 * 60 * 1000
const START = Date.parse('2026-01-01T10:00:00Z')
const SHA256 = 'a'.repeat(64)
const SECRET = 'change-me-'.repeat(4)
const CONFIG: AppConfig = { databaseUrl: '', port: 0, sessionSecret: SECRET, cookieSecure: true, storageDir: '/data' }

const queryOf = ({ url }: ModelLink) =>
  modelLinkQuerySchema.parse(Object.fromEntries(new URL(url, 'http://localhost').searchParams))

describe('SignedModelLinks', () => {
  let time = START
  const links = new SignedModelLinks(CONFIG, () => time)

  const createAt = (now: number): ModelLink => {
    time = now
    return links.create({ sha256: SHA256, sizeBytes: 10 })
  }

  it.each([0, 1, HOUR_MS / 2, HOUR_MS - 1])('ссылка через %i мс от начала часа живёт от часа до двух', (shift) => {
    const { expiresAt } = createAt(START + shift)
    const lifetime = Date.parse(expiresAt) - time

    expect(lifetime).toBeGreaterThanOrEqual(HOUR_MS)
    expect(lifetime).toBeLessThanOrEqual(2 * HOUR_MS)
  })

  it('адрес не меняется в пределах часа', () => {
    const first = createAt(START)

    expect(createAt(START + HOUR_MS - 1)).toEqual(first)
    expect(createAt(START + HOUR_MS).url).not.toBe(first.url)
  })

  it('принимает ссылку до последнего мгновения и не позже', () => {
    const link = createAt(START)
    const query = queryOf(link)

    expect(links.verify(SHA256, query)).toBe(2 * 60 * 60)
    time = Date.parse(link.expiresAt) - 1
    expect(links.verify(SHA256, query)).toBe(0)
    time += 1
    expect(() => links.verify(SHA256, query)).toThrow(expect.objectContaining({ code: 'link_expired' }))
  })

  it('чужой хэш, срок и подпись не проходят даже у истёкшей ссылки', () => {
    const query = queryOf(createAt(START))
    const invalid = expect.objectContaining({ code: 'link_invalid' }) as Error

    for (const now of [START, START + 5 * HOUR_MS]) {
      time = now
      expect(() => links.verify('b'.repeat(64), query)).toThrow(invalid)
      expect(() => links.verify(SHA256, { ...query, expires: query.expires + 3600 })).toThrow(invalid)
      expect(() => links.verify(SHA256, { ...query, signature: 'A'.repeat(43) })).toThrow(invalid)
      expect(() => links.verify(SHA256, { ...query, signature: '' })).toThrow(invalid)
    }
  })

  it('ключ зависит от секрета, но сам секрет им не служит', () => {
    const query = queryOf(createAt(START))
    const other = new SignedModelLinks({ ...CONFIG, sessionSecret: 'another-'.repeat(4) }, () => START)
    const direct = createHmac('sha256', SECRET).update(`${SHA256}.${query.expires}`).digest('base64url')

    expect(queryOf(other.create({ sha256: SHA256, sizeBytes: 10 })).signature).not.toBe(query.signature)
    expect(direct).not.toBe(query.signature)
  })
})
