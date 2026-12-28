import type { Page } from '@playwright/test'

import type { Rgb } from '../tests/fixtures/images'

export type MaskArea = { left: number; right: number; top: number; bottom: number; share: number }

/** Где на экране стоит цвет маски: доли ширины и высоты и доля площади. `null` — цвета нет. */
export const findColor = async (page: Page, color: Rgb, tolerance = 3): Promise<MaskArea | null> => {
  // Снимок страницы, а не чтение канваса: буфер WebGL после показа пуст. Интерфейс поверх сцены на время прячем
  const png = await page.screenshot({ style: '#app { visibility: hidden }' })

  return page.evaluate(
    async ({ source, target, limit }) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const { width, height } = image
      const canvas = document.createElement('canvas')
      Object.assign(canvas, { width, height })
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)

      const area = { left: width, right: -1, top: height, bottom: -1, count: 0 }
      for (let i = 0; i < width * height; i++) {
        if (target.some((value, channel) => Math.abs(data[i * 4 + channel] - value) > limit)) continue
        const [x, y] = [i % width, Math.floor(i / width)]
        area.left = Math.min(area.left, x)
        area.right = Math.max(area.right, x)
        area.top = Math.min(area.top, y)
        area.bottom = Math.max(area.bottom, y)
        area.count += 1
      }
      if (area.count === 0) return null
      return {
        left: area.left / width,
        right: (area.right + 1) / width,
        top: area.top / height,
        bottom: (area.bottom + 1) / height,
        share: area.count / (width * height),
      }
    },
    { source: `data:image/png;base64,${png.toString('base64')}`, target: [...color], limit: tolerance }
  )
}
