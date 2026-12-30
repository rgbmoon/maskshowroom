import { describe, expect, it } from 'vitest'

import { parseSiteOrigin } from '#src/showrooms/utils'

describe('parseSiteOrigin', () => {
  it.each([
    ['https://example.com', 'https://example.com'],
    ['https://Example.com:8443/', 'https://example.com:8443'],
    ['http://localhost:8080', 'http://localhost:8080'],
    ['http://api:3000', 'http://api:3000'],
  ])('%s', (address, origin) => {
    expect(parseSiteOrigin(address)).toBe(origin)
  })

  it.each([
    'example.com',
    'http://example.com',
    'http://203.0.113.7',
    'ftp://example.com',
    'https://example.com/admin',
    'https://example.com/?a=1',
    'https://user:change-me@example.com',
    '',
  ])('не принимает %j', (address) => {
    expect(() => parseSiteOrigin(address)).toThrow(expect.objectContaining({ code: 'validation_failed' }))
  })
})
