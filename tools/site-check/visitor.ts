import { expect } from '@playwright/test'
import type { Browser, BrowserContext, BrowserContextOptions, Page } from '@playwright/test'
import sharp from 'sharp'

import { areaOf } from '../../apps/web/e2e/screen'
import { TOUR_MEMORY } from '../../apps/web/src/stores/tour-constants'

import type { Mask } from './masks'
import { SITE } from './settings.mjs'

/** Маска крупнее этой доли картинки. В ряду масок тот же цвет есть на вырезке, но она меньше. */
const MASK_MIN_SHARE = 0.02
/** Насколько цвет меняет сжатие текстуры и самой картинки. */
const COLOR_TOLERANCE = 8

/** Браузер посетителя или администратора и всё плохое, что в нём случилось. */
export type Visitor = {
  context: BrowserContext
  page: Page
  /** Нарушения политики безопасности и ошибки: из событий страницы и из консоли. */
  problems: string[]
  /** Хэши моделей, которые запросила страница. */
  models: string[]
}

export const openVisitor = async (browser: Browser, options: BrowserContextOptions = {}): Promise<Visitor> => {
  // Тур уже пройден: он сам ведёт вид и говорит вместо «is ready»
  const localStorage = [{ name: TOUR_MEMORY.seen, value: '1' }]
  const context = await browser.newContext({
    ...options,
    storageState: { cookies: [], origins: [{ origin: SITE, localStorage }] },
  })
  const problems: string[] = []
  const models: string[] = []

  await context.exposeBinding('reportViolation', (_source, text: string) => {
    problems.push(`политика: ${text}`)
  })
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', ({ effectiveDirective, blockedURI }) => {
      const { reportViolation } = window as unknown as { reportViolation: (text: string) => Promise<void> }
      void reportViolation(`${location.pathname} ${effectiveDirective} ${blockedURI}`)
    })
  })
  context.on('console', (message) => {
    // Панель узнаёт, кто вошёл, и браузер сам пишет в консоль об ответе «никто»
    const isSessionCheck = message.location().url.endsWith('/api/auth/me') && message.text().includes('401')
    if (message.type() === 'error' && !isSessionCheck) problems.push(`консоль: ${message.text()}`)
  })
  context.on('weberror', (event) => problems.push(`страница: ${event.error().message}`))
  context.on('request', (request) => {
    const sha256 = modelHash(request.url())
    if (sha256) models.push(sha256)
  })

  return { context, page: await context.newPage(), problems, models }
}

/** Хэш модели из её ссылки. */
export const modelHash = (url: string): string | undefined => /\/api\/models\/([0-9a-f]{64})/.exec(url)?.[1]

/** Есть ли маска на картинке: крупное пятно её цвета. */
export const showsMask = async (image: Buffer, { color }: Mask): Promise<boolean> => {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const area = areaOf({ width: info.width, height: info.height, data }, color, COLOR_TOLERANCE)

  return area !== null && area.share > MASK_MIN_SHARE
}

/** Ждёт маску на экране: загрузка кончилась, и сцена её нарисовала. */
export const expectMaskOnStage = async (page: Page, mask: Mask): Promise<void> => {
  await expect.poll(async () => showsMask(await page.screenshot(), mask), `на сцене видна «${mask.title}»`).toBe(true)
}
