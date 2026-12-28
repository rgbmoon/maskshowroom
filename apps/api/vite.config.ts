import { defineConfig } from 'vitest/config'

// Сборка в Node: зависимости остаются в node_modules, а исходники contracts входят в бандл. Декораторы компилирует oxc по
// `experimentalDecorators` из tsconfig.json; метаданных типов он не пишет, поэтому токены в @Inject явные.
export default defineConfig({
  build: {
    ssr: true,
    target: 'node26',
    sourcemap: true,
    rolldownOptions: {
      input: { main: 'src/main.ts' },
      output: { entryFileNames: '[name].js' },
    },
  },
  test: {
    name: 'api',
    // Тесты с базой лежат в tests/db/ и идут в контейнере
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
  },
})
