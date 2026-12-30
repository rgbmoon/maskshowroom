import { defineConfig } from '@playwright/test'

import { SITE } from './settings.mjs'

// Сроки — как в apps/web/playwright.config.ts: сцену рисует процессор. Обработка тяжёлой маски идёт на том же процессоре
export default defineConfig({
  testDir: '.',
  outputDir: '/results',
  reporter: 'list',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: SITE,
    // Сертификат местный: его выпустил сам прокси
    ignoreHTTPSErrors: true,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
})
