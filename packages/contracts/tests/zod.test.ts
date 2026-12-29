import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('схемы не собирают код на лету: политика безопасности сайта это запрещает', async () => {
  const compile = vi.fn()
  vi.stubGlobal('Function', compile)

  // Импорт после подмены: возможность собрать код zod проверяет один раз, при создании первой схемы
  const { createShowroomRequestSchema } = await import('#src/showrooms')
  createShowroomRequestSchema.parse({ title: 'Mask', modelId: '33333333-3333-4333-8333-333333333333' })

  expect(compile).not.toHaveBeenCalled()
})
