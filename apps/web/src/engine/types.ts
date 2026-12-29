import type { Camera, Object3D, Scene, Texture } from 'three'

/** Сцена глазами хоста канваса: что рисовать и какой камерой. */
export type StageScene = {
  readonly scene: Scene
  readonly camera: Camera
  /** Запускает контроллеры сцены. */
  mount: (reflections: ReflectionSource) => void
  /** Контекст WebGL вернулся после потери: снимает заново то, что лежало только на видеокарте. */
  restore: () => void
  /** Размер канваса в CSS-пикселях, оба числа больше нуля. */
  resize: (width: number, height: number) => void
  destroy: () => void
}

/** Делает карты отражений. Рендерера сцена не видит: он появляется вместе с канвасом. */
export type ReflectionSource = {
  /** Снимает карту с окружения. Карта действует до следующего вызова: тогда её память освобождается. */
  bake: (surroundings: Scene) => Texture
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
