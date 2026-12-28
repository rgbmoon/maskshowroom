import { defineConfig } from 'vitest/config'

// Тесты с настоящей базой. Запуск — в контейнере: docker compose run --rm test-api
export default defineConfig({
  test: {
    name: 'api-db',
    include: ['tests/db/**/*.test.ts'],
    environment: 'node',
  },
})
