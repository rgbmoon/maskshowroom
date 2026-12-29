import type { Page } from '@playwright/test'

declare global {
  interface Window {
    /** Сколько мс стоит кадр сцены по часам сайта. */
    frameCost?: number
  }
}

const FAST = 5

/**
 * Подменяет странице часы внутри кадров сцены: кадр длится столько, сколько сказано, а не сколько его рисует процессор.
 * Иначе ступень качества зависела бы от загрузки компьютера, на котором идут тесты. Меняются только часы, по которым сайт
 * судит о скорости: движение идёт по времени кадров браузера, как и без подмены.
 */
export const installFrameClock = async (page: Page, cost = FAST): Promise<void> => {
  await page.addInitScript((initial) => {
    // Скрипт могли поставить дважды: первый решает
    if (window.frameCost !== undefined) return
    window.frameCost = initial

    const [request, now] = [window.requestAnimationFrame.bind(window), performance.now.bind(performance)]
    let total = 0
    let isInFrame = false
    window.requestAnimationFrame = (callback) => {
      // Сам Playwright и тесты тоже ждут кадров, но их скрипты лежат не в сборке
      if (!new Error().stack?.includes('/assets/')) return request(callback)
      return request((time) => {
        total += Math.max(window.frameCost ?? 0, 1000 / 60)
        isInFrame = true
        try {
          callback(time)
        } finally {
          isInFrame = false
        }
      })
    }
    performance.now = () => (isInFrame ? total : now())

    // Пробный кадр сайт считает законченным, когда прочитал с него точку
    const prototype = WebGL2RenderingContext.prototype as unknown as {
      readPixels: (...args: unknown[]) => void
    }
    const { readPixels } = prototype
    prototype.readPixels = function (...args) {
      readPixels.apply(this, args)
      if (isInFrame) total += window.frameCost ?? 0
    }
  }, cost)
}

export const setFrameCost = (page: Page, cost: number): Promise<void> =>
  page.evaluate((value) => {
    window.frameCost = value
  }, cost)
