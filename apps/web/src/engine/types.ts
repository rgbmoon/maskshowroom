import type { Camera, Object3D, Scene, Texture } from 'three'

/** Сцена глазами хоста канваса: что рисовать и какой камерой. */
export type StageScene = {
  readonly scene: Scene
  readonly camera: Camera
  /** Запускает контроллеры сцены. */
  mount: (reflections: ReflectionSource, snapshots: SnapshotSource) => void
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

/** Каким получится снимок сцены. */
export type SnapshotFormat = {
  /** Сторона квадрата, пиксели. */
  readonly side: number
  readonly contentType: 'image/jpeg' | 'image/png'
  /** Там, где ничего не нарисовано, снимок прозрачный, а не чёрный. */
  readonly isTransparent: boolean
}

/** Снимает сцену мимо экрана. */
export type SnapshotSource = {
  /** Рисует сразу, до возврата промиса: дальше сцену можно менять. Ждать остаётся только готового файла. */
  shoot: (scene: Scene, camera: Camera, format: SnapshotFormat) => Promise<Blob>
}

/** Лампа для снимка. Положения — относительно точки лица, метры. */
export type SnapshotLight = {
  /** Высота точки лица над полом: за ней идёт весь свет. */
  readonly faceHeight: number
  readonly position: readonly [number, number, number]
  readonly target: readonly [number, number, number]
  /** Высота кадра у маски, метры: от неё зависит охват тени. */
  readonly frameHeight: number
}

/** Та часть `window`, на которой стоит тикер: в тесте кадры выдаёт сам тест. */
export type TickerWindow = Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> & {
  readonly document: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>
}

/** Шаг анимации; `delta` — секунды с прошлого кадра. */
export type FrameUpdate = (delta: number) => void

/** Какие кадры нужны анимации. */
export type FrameOptions = {
  /** Сколько кадров в секунду хватает. Не задано — нужен каждый. */
  readonly fps?: number
  /** Самый длинный шаг, секунды. Не задан — `FRAME_DELTA_MAX`. */
  readonly deltaMax?: number
  /** Шагает после остальных: ей нужен их итог в этом же кадре. */
  readonly isLast?: boolean
}

/** Что делает посетитель на сцене. Расстояния — CSS-пиксели, время — секунды. */
export type GestureHandlers = {
  /** Палец или кнопка мыши легли на сцену. */
  onGrab: () => void
  /** Один палец сдвинулся вправо на `dx` и вниз на `dy`. */
  onDrag: (dx: number, dy: number) => void
  /** Последний палец отпущен; `speed` — скорость вправо в этот момент. */
  onRelease: (speed: number) => void
  /** Два пальца развели в `factor` раз. */
  onPinch: (factor: number) => void
  onPinchEnd: () => void
  /** Колесо или щипок на трекпаде: приблизить в `factor` раз. Конца у этого жеста нет. */
  onWheel: (factor: number) => void
  onDoubleTap: () => void
}

/** Точка сцены, CSS-пиксели от её левого верхнего угла. */
export type StagePoint = {
  readonly x: number
  readonly y: number
}

/** Чем посетитель показывает на сцену. */
export type StagePointer = {
  /** Курсор над любым местом страницы или единственный палец на сцене; `null` — показывать нечем. */
  readonly point: StagePoint | null
  readonly isTouch: boolean
  /** Сцену держат пальцем или кнопкой мыши. */
  readonly isHeld: boolean
}

/** Точка экрана и время события, мс. */
export type GesturePoint = {
  readonly x: number
  readonly y: number
  readonly time: number
}

/** Щипок на трекпаде в Safari. В стандарте DOM этого события нет. */
export type TrackpadPinchEvent = UIEvent & {
  /** Во сколько раз развели пальцы с начала жеста. */
  readonly scale: number
}

declare global {
  interface HTMLElementEventMap {
    gesturestart: TrackpadPinchEvent
    gesturechange: TrackpadPinchEvent
    gestureend: TrackpadPinchEvent
  }
}

/** Та часть `window`, по которой жесты узнают, что окно потеряло фокус. */
export type GestureWindow = Pick<Window, 'addEventListener'>

/** Где лежит модель и сколько байтов ждать: размер нужен только для доли скачанного. */
export type ModelFile = {
  readonly url: string
  readonly sizeBytes?: number
}

export type ModelLoadOptions = {
  signal: AbortSignal
  /** Доля скачанного, от 0 до 1. */
  onProgress?: (share: number) => void
}

export type ModelLoader = {
  /** Возвращает модель, память которой освобождает вызывающий. */
  load: (file: ModelFile, options: ModelLoadOptions) => Promise<Object3D>
}

export type ModelLoadErrorDetails = {
  status?: number
  cause?: unknown
}
