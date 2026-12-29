import type { Page } from '@playwright/test'

import type { Rgb } from '../tests/fixtures/images'

export type MaskArea = { left: number; right: number; top: number; bottom: number; share: number }

/** Снимок сцены: точки RGBA построчно, сверху вниз. */
export type Picture = { width: number; height: number; data: Uint8Array }

/** Снимает страницу, а не канвас: буфер WebGL после показа пуст. Интерфейс поверх сцены на время прячет. */
export const capture = async (page: Page): Promise<Picture> => {
  return decodePng(page, await page.screenshot({ style: '#app { visibility: hidden }' }))
}

/** Разбирает снимок страницы на точки. */
export const decodePng = async (page: Page, png: Buffer): Promise<Picture> => {
  const { width, height, base64 } = await page.evaluate(
    async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      const url = await new Promise<string>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.readAsDataURL(new Blob([data]))
      })
      return { width: image.width, height: image.height, base64: url.slice(url.indexOf(',') + 1) }
    },
    `data:image/png;base64,${png.toString('base64')}`
  )
  return { width, height, data: Buffer.from(base64, 'base64') }
}

/** Где на экране стоит цвет маски: доли ширины и высоты и доля площади. `null` — цвета нет. */
export const findColor = async (page: Page, color: Rgb, tolerance = 3): Promise<MaskArea | null> =>
  areaOf(await capture(page), color, tolerance)

/** То же на готовом снимке. */
export const areaOf = ({ width, height, data }: Picture, color: Rgb, tolerance = 3): MaskArea | null => {
  const area = { left: width, right: -1, top: height, bottom: -1, count: 0 }
  for (let i = 0; i < width * height; i++) {
    if (color.some((value, channel) => Math.abs(data[i * 4 + channel] - value) > tolerance)) continue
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
}
