import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Декораторы inversify и MobX компилирует oxc по `experimentalDecorators` из tsconfig.json
export default defineConfig({
  plugins: [react()],
  test: {
    name: 'web',
    include: ['tests/**/*.test.{ts,tsx}'],
    // Файл с браузерным API объявляет среду сам: `// @vitest-environment jsdom` в первой строке
    environment: 'node',
    passWithNoTests: true,
  },
})
