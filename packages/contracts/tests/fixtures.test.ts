import { describe, expect, it } from 'vitest'
import type { ZodType } from 'zod'

import { SESSION_USER_FIXTURE } from '#fixtures/auth'
import { NOT_FOUND_FIXTURE, UNAUTHORIZED_FIXTURE, VALIDATION_FAILED_FIXTURE } from '#fixtures/errors'
import {
  ADMIN_SHOWROOM_FIXTURE,
  ADMIN_SHOWROOM_LIST_FIXTURE,
  SHOWROOM_FIXTURE,
  SHOWROOM_LIST_FIXTURE,
  UPLOADED_CUTOUT_FIXTURE,
  UPLOADED_MODEL_FIXTURE,
  UPLOADED_PREVIEW_FIXTURE,
} from '#fixtures/showrooms'
import { sessionUserSchema } from '#src/auth'
import { apiErrorSchema } from '#src/errors'
import { modelLinkQuerySchema, uploadedCutoutSchema, uploadedModelSchema, uploadedPreviewSchema } from '#src/models'
import { adminShowroomListSchema, adminShowroomSchema, showroomListSchema, showroomSchema } from '#src/showrooms'

const CASES: [name: string, schema: ZodType, fixture: unknown][] = [
  ['каталог', showroomListSchema, SHOWROOM_LIST_FIXTURE],
  ['маска', showroomSchema, SHOWROOM_FIXTURE],
  ['список админа', adminShowroomListSchema, ADMIN_SHOWROOM_LIST_FIXTURE],
  ['маска админа', adminShowroomSchema, ADMIN_SHOWROOM_FIXTURE],
  ['загруженная модель', uploadedModelSchema, UPLOADED_MODEL_FIXTURE],
  ['загруженная миниатюра', uploadedPreviewSchema, UPLOADED_PREVIEW_FIXTURE],
  ['загруженная вырезка', uploadedCutoutSchema, UPLOADED_CUTOUT_FIXTURE],
  ['администратор', sessionUserSchema, SESSION_USER_FIXTURE],
  ['ошибка 404', apiErrorSchema, NOT_FOUND_FIXTURE],
  ['ошибка 401', apiErrorSchema, UNAUTHORIZED_FIXTURE],
  ['ошибка полей', apiErrorSchema, VALIDATION_FAILED_FIXTURE],
]

// Тип не видит формата uuid, дат и чисел: на битой фикстуре веб проверял бы ответ, которого API не даёт
describe('фикстуры ответов', () => {
  it.each(CASES)('%s проходит свою схему без потерь', (_name, schema, fixture) => {
    expect(schema.parse(fixture)).toEqual(fixture)
  })

  it('ссылка на модель несёт срок и подпись, которые примет API', () => {
    const { searchParams } = new URL(SHOWROOM_FIXTURE.model.url, 'https://example.com')
    const { expires } = modelLinkQuerySchema.parse(Object.fromEntries(searchParams))

    expect(new Date(expires * 1000).toISOString()).toBe(SHOWROOM_FIXTURE.model.expiresAt)
  })
})
