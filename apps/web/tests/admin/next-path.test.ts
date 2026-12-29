import { describe, expect, it } from 'vitest'

import { resolveNextPath } from '#src/pages/admin/utils'

const ORIGIN = 'https://example.com'

describe('resolveNextPath', () => {
  it.each(['/admin/new', '/admin/1?tab=2'])('accepts %s', (next) => {
    expect(resolveNextPath(next, ORIGIN)).toBe(next)
  })

  it.each([
    null,
    '',
    '/',
    '/administrator',
    '/admin/../secret',
    '/admin/%2e%2e/secret',
    '/admin/login?next=/admin/new',
    '//evil.example/admin/new',
    '/\\evil.example/admin/new',
    'https://evil.example/admin/new',
    'javascript:alert(1)//admin/',
    'https://[',
  ])('replaces %s with the list', (next) => {
    expect(resolveNextPath(next, ORIGIN)).toBe('/admin')
  })
})
