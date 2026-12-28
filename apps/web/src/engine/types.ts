import type { Camera, Object3D, Scene } from 'three'

/** Сцена глазами хоста канваса: что рисовать и какой камерой. */
export type StageScene = {
  readonly scene: Scene
  readonly camera: Camera
  /** Запускает контроллеры сцены. */
  mount: () => void
  /** Размер канваса в CSS-пикселях, оба числа больше нуля. */
  resize: (width: number, height: number) => void
  destroy: () => void
}

/** Та часть `window`, на которой стоит тикер: в тесте кадры выдаёт сам тест. */
export type TickerWindow = Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> & {
  readonly document: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>
}

/** Шаг анимации; `delta` — секунды с прошлого кадра. */
export type FrameUpdate = (delta: number) => void

/** Где лежит модель и сколько байтов ждать. */
export type ModelFile = {
  readonly url: string
  readonly sizeBytes: number
}

export type ModelLoadOptions = {
  signal: AbortSignal
  /** Доля скачанного, от 0 до 1. */
  onProgress: (share: number) => void
}

export type ModelLoader = {
  /** Возвращает модель, память которой освобождает вызывающий. */
  load: (file: ModelFile, options: ModelLoadOptions) => Promise<Object3D>
}

export type ModelLoadErrorDetails = {
  status?: number
  cause?: unknown
}
