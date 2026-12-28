import { describe, expect, it } from 'vitest'

import { loginRequestSchema } from '#src/auth'
import { TITLE_MAX_LENGTH } from '#src/constants'
import { fileParamsSchema, modelLinkQuerySchema } from '#src/models'
import { createShowroomRequestSchema, updateShowroomRequestSchema } from '#src/showrooms'

const MODEL_ID = '33333333-3333-4333-8333-333333333333'

describe('создание шоурума', () => {
  it('обрезает пробелы вокруг названия', () => {
    expect(createShowroomRequestSchema.parse({ title: '  Mask  ', modelId: MODEL_ID }).title).toBe('Mask')
  })

  it.each([
    ['пустое название', { title: '   ', modelId: MODEL_ID }],
    ['слишком длинное название', { title: 'a'.repeat(TITLE_MAX_LENGTH + 1), modelId: MODEL_ID }],
    ['нет модели', { title: 'Mask' }],
    ['NUL в названии', { title: 'Mask\0', modelId: MODEL_ID }],
    ['чужое поле', { title: 'Mask', modelId: MODEL_ID, createdAt: '2026-01-01T00:00:00.000Z' }],
  ])('отклоняет: %s', (_name, body) => {
    expect(createShowroomRequestSchema.safeParse(body).success).toBe(false)
  })
})

describe('изменение шоурума', () => {
  it('принимает одно поле', () => {
    expect(updateShowroomRequestSchema.parse({ title: 'Mask' })).toEqual({ title: 'Mask' })
  })

  it.each([
    ['пустое тело', {}],
    ['чужое поле', { id: MODEL_ID }],
  ])('отклоняет: %s', (_name, body) => {
    expect(updateShowroomRequestSchema.safeParse(body).success).toBe(false)
  })
})

describe('поправки посадки', () => {
  const fit = { scale: 1.2, offset: [0, 35, -4.5], rotation: [0, 180, 0] }

  it('изменение без поправок их не подставляет: иначе правка названия сбросила бы посадку', () => {
    expect(updateShowroomRequestSchema.parse({ title: 'Mask' })).not.toHaveProperty('fit')
    expect(updateShowroomRequestSchema.parse({ fit })).toEqual({ fit })
  })

  it.each([
    ['нулевой масштаб', { ...fit, scale: 0 }],
    ['масштаб не число', { ...fit, scale: null }],
    ['сдвиг за пределами', { ...fit, offset: [0, 201, 0] }],
    ['две оси вместо трёх', { ...fit, rotation: [0, 0] }],
    ['часть полей', { scale: 1 }],
    ['чужое поле', { ...fit, unit: 'cm' }],
  ])('отклоняет: %s', (_name, value) => {
    expect(updateShowroomRequestSchema.safeParse({ fit: value }).success).toBe(false)
  })
})

describe('вход', () => {
  it('не меняет пароль', () => {
    expect(loginRequestSchema.parse({ login: ' admin ', password: ' change-me ' })).toEqual({
      login: 'admin',
      password: ' change-me ',
    })
  })
})

describe('адрес файла', () => {
  it.each(['../etc/passwd', 'A'.repeat(64), 'a'.repeat(63), `${'a'.repeat(64)}\n`])('отклоняет имя %j', (sha256) => {
    expect(fileParamsSchema.safeParse({ sha256 }).success).toBe(false)
  })

  it.each([
    ['срок со знаком', { expires: '-1', signature: 'c'.repeat(43) }],
    ['срок не числом', { expires: '1e9', signature: 'c'.repeat(43) }],
    ['короткая подпись', { expires: '4102444800', signature: 'c' }],
    ['нет подписи', { expires: '4102444800' }],
  ])('отклоняет ссылку: %s', (_name, query) => {
    expect(modelLinkQuerySchema.safeParse(query).success).toBe(false)
  })
})
