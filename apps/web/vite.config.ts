import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Декораторы inversify и MobX компилирует oxc по `experimentalDecorators` из tsconfig.json
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Веб и API живут на одном адресе, как и на сервере; в Compose адрес API приходит из окружения
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
        // Host остаётся адресом сайта: API сверяет с ним Origin и чужие запросы отклоняет
        changeOrigin: false,
      },
    },
  },
  build: {
    rolldownOptions: {
      // three.js меняется реже нашего кода: в своём чанке он остаётся в кэше браузера между выпусками
      output: { codeSplitting: { groups: [{ name: 'three', test: /\/node_modules\/three\// }] } },
    },
  },
  test: {
    name: 'web',
    include: ['tests/**/*.test.{ts,tsx}'],
    // Файл с браузерным API объявляет среду сам: `// @vitest-environment jsdom` в первой строке
    environment: 'node',
    passWithNoTests: true,
  },
})
