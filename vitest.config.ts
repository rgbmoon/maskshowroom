import { defineConfig } from 'vitest/config'

// Тесты с базой сюда не входят: они идут в контейнере, см. apps/api/vitest.db.config.ts
export default defineConfig({
  test: { projects: ['packages/*/vitest.config.ts', 'apps/*/{vite,vitest}.config.ts'] },
})
