import { expect } from '@playwright/test'
import type { Locator, Page, Route } from '@playwright/test'

import { TOUR_MEMORY } from '#src/stores/tour-constants'
import { oklchToHex } from '#src/utils/oklch'
import { DEFAULT_MASK_FIT } from '@maskshowroom/contracts/constants'
import { MODEL_LINK_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { Showroom } from '@maskshowroom/contracts/showrooms'

import { createGlb } from '../tests/fixtures/glb'
import type { Image } from '../tests/fixtures/glb'
import { createPng } from '../tests/fixtures/images'
import type { Rgb } from '../tests/fixtures/images'
import { createFaceShape } from '../tests/fixtures/shapes'

import { installFrameClock } from './frame-clock'

export type Mask = {
  id: string
  title: string
  color: Rgb
  roomColor: string
  glb: Buffer<ArrayBuffer>
  /** Снимков у маски может не быть. */
  previewUrl?: string
  cutoutUrl?: string
}

const idOf = (index: number) => `${String(index).repeat(8)}-1111-4111-8111-111111111111`

/** Три разные маски. Цвет каждой на экране точно известен: материал без освещения. */
export const createMasks = async (page: Page): Promise<Mask[]> => {
  const [red, green, blue]: Rgb[] = [
    [200, 60, 40],
    [40, 140, 70],
    [50, 80, 190],
  ]
  const png = (color: Rgb, side: number): Image => ({ mimeType: 'image/png', data: createPng(side, color) })

  return [
    {
      title: 'Red',
      color: red,
      roomColor: oklchToHex({ l: 0.7, c: 0.09, h: 33 }),
      glb: createGlb({ size: [20, 16, 8], color: png(red, 64), unlit: true }),
    },
    {
      title: 'Green',
      color: green,
      roomColor: oklchToHex({ l: 0.49, c: 0.08, h: 150 }),
      // Как файлы сервера: сжатые вершины и WebP
      glb: createGlb({
        size: [0.2, 0.3, 0.1],
        segments: 12,
        color: { mimeType: 'image/webp', data: await toWebp(page, createPng(128, green)) },
        unlit: true,
        compressed: true,
      }),
    },
    {
      title: 'Blue',
      color: blue,
      roomColor: oklchToHex({ l: 0.66, c: 0.1, h: 265 }),
      glb: createGlb({ segments: 5, color: png(blue, 32), unlit: true }),
    },
  ].map((mask, index) => ({ ...mask, id: idOf(index + 1) }))
}

/** Маска с освещением и картой нормалей: у неё больше текстур и другой шейдер. */
export const createLitMask = (): Mask => ({
  id: idOf(4),
  title: 'Lit',
  color: [180, 180, 180],
  roomColor: oklchToHex({ l: 0.75, c: 0.012, h: 70 }),
  glb: createGlb({
    segments: 7,
    color: { mimeType: 'image/png', data: createPng(256, [180, 180, 180]) },
    normal: { mimeType: 'image/png', data: createPng(64, [128, 128, 255]) },
  }),
})

/** Личина с прорезями глаз под чёрным лаком: у неё есть и тень с просветами, и отражения. */
export const createLacquerMask = (roomColor = oklchToHex({ l: 0.72, c: 0.09, h: 60 })): Mask => ({
  id: idOf(5),
  title: 'Lacquer',
  color: [0, 0, 0],
  roomColor,
  glb: createGlb({ size: [0.2, 0.24, 0.1], shape: createFaceShape(), baseColor: [0, 0, 0], roughness: 0.15 }),
})

/** Та же личина без толщины: одна поверхность, видимая только спереди. */
export const createShellMask = (): Mask => ({
  ...createLacquerMask(),
  id: idOf(6),
  title: 'Shell',
  glb: createGlb({ size: [0.2, 0.24, 0.1], shape: createFaceShape({ isShell: true }), roughness: 0.6 }),
})

/** Почти белая личина: на ней первой пропадает рельеф. */
export const createWhiteMask = (): Mask => ({
  ...createLacquerMask(oklchToHex({ l: 0.76, c: 0.012, h: 70 })),
  id: idOf(7),
  title: 'White',
  color: [255, 255, 255],
  glb: createGlb({ size: [0.2, 0.24, 0.1], shape: createFaceShape(), baseColor: [0.9, 0.9, 0.9], roughness: 0.5 }),
})

/** Тёмная матовая личина: ярких бликов на ней нет, и сжимать нечего. */
export const createDarkMask = (): Mask => ({
  ...createLacquerMask(oklchToHex({ l: 0.48, c: 0.07, h: 150 })),
  id: idOf(8),
  title: 'Dark',
  glb: createGlb({ size: [0.2, 0.24, 0.1], shape: createFaceShape(), baseColor: [0.02, 0.05, 0.03], roughness: 0.6 }),
})

/** Адрес модели фигуры в сборке. */
export const FIGURE_FILE = /\/assets\/figure-[^/]*\.glb$/

export const refuse = (route: Route): Promise<void> => route.fulfill({ status: 500, body: '' })

/** Чем на странице выбирают маску: плитка списка или ячейка ряда. */
export const maskButton = (page: Page, title: string): Locator => page.getByRole('link', { name: title, exact: true })

/** Название маски на её странице. */
export const maskHeading = (page: Page, title: string): Locator =>
  page.getByRole('heading', { level: 1, name: title, exact: true })

/** Выбирает маску в списке или в ряду и ждёт, пока она появится на сцене. */
export const showMask = async (page: Page, { title }: Mask): Promise<void> => {
  // Маска может быть уже открыта: у единственной нет ряда, и нажимать нечего. Что из двух, видно, когда список пришёл
  await expect(maskHeading(page, title).or(maskButton(page, title)).first()).toBeVisible()
  if (!(await maskHeading(page, title).isVisible())) await maskButton(page, title).click()
  await expect(maskHeading(page, title)).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(`${title} is ready.`)
}

export const expectMaskReady = async (page: Page): Promise<void> => {
  await expect(page.getByRole('status')).toHaveText(/ is ready\.$/)
}

/**
 * Подставной API и ровные часы кадров. Ссылка на модель каждый раз новая, как у сервера. Тур по умолчанию уже пройден: он
 * сам ведёт вид.
 */
export const serveMasks = async (page: Page, masks: Mask[], { hasTour = false }: { hasTour?: boolean } = {}) => {
  if (!hasTour) await page.addInitScript((key) => localStorage.setItem(key, '1'), TOUR_MEMORY.seen)

  const requests: { showrooms: string[]; models: string[] } = { showrooms: [], models: [] }
  const links = new Map<string, Mask>()
  const summaries = masks.map(({ id, title, roomColor, previewUrl = null, cutoutUrl = null }) => ({
    id,
    title,
    previewUrl,
    cutoutUrl,
    roomColor,
  }))
  const answers = {
    list: (route: Route): Promise<void> => route.fulfill({ json: { items: summaries } }),
    model: (route: Route, mask: Mask): Promise<void> => fulfillModel(route, mask),
  }

  await installFrameClock(page)
  await page.route('**/api/showrooms', (route) => answers.list(route))
  await page.route('**/api/showrooms/*', async (route) => {
    const index = masks.findIndex(({ id }) => route.request().url().endsWith(id))
    const mask = masks[index]
    requests.showrooms.push(mask.title)
    const url = `/api/models/${requests.showrooms.length}`
    links.set(url, mask)
    const showroom: Showroom = {
      ...summaries[index],
      model: { ...MODEL_LINK_FIXTURE, url, sizeBytes: mask.glb.length },
      lightModel: null,
      fit: DEFAULT_MASK_FIT,
    }
    await route.fulfill({ json: showroom })
  })
  await page.route('**/api/models/*', async (route) => {
    const { pathname } = new URL(route.request().url())
    const mask = links.get(pathname)
    if (!mask) throw new Error(`Unknown model link ${pathname}`)
    requests.models.push(mask.title)
    await answers.model(route, mask)
  })

  return { requests, answers }
}

/** Отдаёт странице только эту долю каждой модели: подставной ответ Playwright приходит сразу целиком. */
export const holdModels = async (page: Page, share: number): Promise<void> => {
  await page.addInitScript((part) => {
    const send = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const response = await send(input, init)
      if (!(input as string).includes('/api/models/')) return response
      const bytes = new Uint8Array(await response.arrayBuffer())
      const body = new ReadableStream({
        start: (controller) => controller.enqueue(bytes.slice(0, Math.ceil(bytes.length * part))),
      })
      return new Response(body, { status: response.status })
    }
  }, share)
}

export const fulfillModel = (route: Route, { glb }: Mask): Promise<void> =>
  route.fulfill({ contentType: 'model/gltf-binary', body: glb })

const toWebp = async (page: Page, png: Buffer): Promise<Uint8Array> => {
  const encoded = await page.evaluate(
    async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d')!.drawImage(image, 0, 0)
      return canvas.toDataURL('image/webp', 1)
    },
    `data:image/png;base64,${png.toString('base64')}`
  )
  const [header, data] = encoded.split(',')
  if (!header.includes('image/webp')) throw new Error('The browser cannot encode WebP')
  return Buffer.from(data, 'base64')
}
