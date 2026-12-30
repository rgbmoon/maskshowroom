import { cp } from 'node:fs/promises'

import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Кладёт миграции рядом с собранным кодом: dist/ самодостаточен, исходники в образ не попадают. */
const copyMigrations = (): Plugin => ({
  name: 'copy-migrations',
  apply: 'build',
  writeBundle: async ({ dir }) => {
    await cp(`${import.meta.dirname}/src/db/migrations`, `${dir}/migrations`, { recursive: true })
  },
})

// Сборка в Node: зависимости остаются в node_modules, а исходники contracts входят в бандл. Декораторы компилирует oxc по
// `experimentalDecorators` из tsconfig.json; метаданных типов он не пишет, поэтому токены в @Inject явные.
export default defineConfig({
  plugins: [copyMigrations()],
  build: {
    ssr: true,
    target: 'node26',
    sourcemap: true,
    rolldownOptions: {
      input: {
        main: 'src/main.ts',
        migrate: 'src/db/migrate.ts',
        'create-admin': 'src/auth/create-admin.ts',
        'send-masks': 'src/showrooms/send-masks.ts',
      },
      // Общие чанки лежат в корне dist/, рядом с migrations/: путь к миграциям считается от файла чанка
      output: { entryFileNames: '[name].js', chunkFileNames: '[name]-[hash].js' },
    },
  },
  test: {
    name: 'api',
    // Тесты с базой лежат в tests/db/ и идут в контейнере
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // Обработка маски — секунды счёта, а на занятом компьютере в несколько раз больше
    testTimeout: 30_000,
    passWithNoTests: true,
  },
})
