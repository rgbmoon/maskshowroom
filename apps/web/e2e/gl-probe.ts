import type { Page } from '@playwright/test'

/** Живые объекты видеопамяти и распакованные картинки по видам. */
export type LiveObjects = Record<string, number>

type Probe = { live: () => LiveObjects; draws: () => number; loseContext: () => void; restoreContext: () => void }

declare global {
  interface Window {
    glProbe: Probe
  }
}

/** Считает вызовы WebGL снаружи, до первого скрипта страницы: в коде сайта крючков для теста нет. */
export const installGlProbe = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const prototype = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>
    const live = new Map<string, Set<unknown>>()
    let draws = 0
    let context: WebGL2RenderingContext | null = null

    for (const kind of ['Buffer', 'Texture', 'VertexArray', 'Program', 'Framebuffer', 'Renderbuffer']) {
      const objects = new Set<unknown>()
      live.set(kind, objects)
      const [create, remove] = [prototype[`create${kind}`], prototype[`delete${kind}`]]
      prototype[`create${kind}`] = function (...args) {
        const object = create.apply(this, args)
        objects.add(object)
        return object
      }
      prototype[`delete${kind}`] = function (...args) {
        objects.delete(args[0])
        return remove.apply(this, args)
      }
    }

    for (const name of ['clear', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const draw = prototype[name]
      prototype[name] = function (...args) {
        draws += 1
        return draw.apply(this, args)
      }
    }

    const bitmaps = new Set<unknown>()
    live.set('ImageBitmap', bitmaps)
    const decode = window.createImageBitmap.bind(window) as (source: ImageBitmapSource) => Promise<ImageBitmap>
    window.createImageBitmap = async (...args: unknown[]) => {
      const bitmap = await decode(...(args as [ImageBitmapSource]))
      bitmaps.add(bitmap)
      return bitmap
    }
    const { close } = Object.getOwnPropertyDescriptors(ImageBitmap.prototype)
    ImageBitmap.prototype.close = function () {
      bitmaps.delete(this)
      close.value?.call(this)
    }

    const getContext = Reflect.get(HTMLCanvasElement.prototype, 'getContext') as (...args: unknown[]) => unknown
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      const created = getContext.apply(this, args)
      if (created instanceof WebGL2RenderingContext) context = created
      return created
    } as typeof HTMLCanvasElement.prototype.getContext

    // Расширение запоминаем при потере: у потерянного контекста его уже не взять
    let extension: WEBGL_lose_context | null = null
    window.glProbe = {
      live: () => Object.fromEntries([...live].map(([kind, objects]) => [kind, objects.size])),
      draws: () => draws,
      loseContext: () => {
        extension = context?.getExtension('WEBGL_lose_context') ?? null
        extension?.loseContext()
      },
      restoreContext: () => extension?.restoreContext(),
    }
  })
}

export const liveObjects = (page: Page): Promise<LiveObjects> => page.evaluate(() => window.glProbe.live())

export const drawCalls = (page: Page): Promise<number> => page.evaluate(() => window.glProbe.draws())

/** Ждёт столько кадров браузера: за это время лишняя отрисовка успела бы случиться. */
export const waitFrames = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (total) =>
      new Promise<void>((resolve) => {
        let left = total
        const next = () => {
          left -= 1
          if (left < 0) resolve()
          else requestAnimationFrame(next)
        }
        next()
      }),
    count
  )
