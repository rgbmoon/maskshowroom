import type { Page } from '@playwright/test'

import type { Mask } from './masks'

/** Рисует маскам снимки: личину с тенью на стене для плитки и её же на прозрачном фоне для ряда. */
export const drawPictures = async (page: Page, masks: Mask[]): Promise<Mask[]> => {
  const pictures = await page.evaluate(
    (list) =>
      list.map(({ color, roomColor }) => {
        const draw = (side: number, isCutout: boolean) => {
          const canvas = document.createElement('canvas')
          canvas.width = side
          canvas.height = side
          const context = canvas.getContext('2d')!
          context.scale(side, side)
          const face = (x: number, y: number, size: number, fill: string) => {
            context.fillStyle = fill
            context.beginPath()
            context.ellipse(x, y, size * 0.36, size * 0.5, 0, 0, Math.PI * 2)
            for (const eye of [-0.15, 0.15]) {
              context.moveTo(x + (eye + 0.08) * size, y - size * 0.1)
              context.ellipse(x + eye * size, y - size * 0.1, size * 0.08, size * 0.04, 0, 0, Math.PI * 2)
            }
            context.fill('evenodd')
          }
          if (isCutout) face(0.5, 0.5, 0.9, `rgb(${color.join()})`)
          else {
            context.fillStyle = roomColor
            context.fillRect(0, 0, 1, 1)
            face(0.85, 0.27, 0.42, 'rgb(0 0 0 / 0.55)')
            face(0.46, 0.44, 0.42, `rgb(${color.join()})`)
          }
          return canvas.toDataURL(isCutout ? 'image/png' : 'image/jpeg')
        }
        return { previewUrl: draw(512, false), cutoutUrl: draw(256, true) }
      }),
    masks
  )
  return masks.map((mask, index) => ({ ...mask, ...pictures[index] }))
}
