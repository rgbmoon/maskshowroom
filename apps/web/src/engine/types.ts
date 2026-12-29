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

/** Кадр глазами того, кто его рисует. */
export type FrameInfo = {
  /** Идёт следом за прошлым: промежуток между ними — это время кадра, а не пауза. */
  readonly isConsecutive: boolean
  /** Сколько кадров в секунду просили в этом промежутке; `Infinity` — каждый. */
  readonly fps: number
  /** Картинка в движении: какой-то анимации нужен каждый кадр. */
  readonly isMoving: boolean
  /** За этим кадром пойдёт следующий. */
  readonly hasNext: boolean
  /** На сцене новое содержимое: кадр платит за его загрузку на видеокарту. */
  readonly isRenewed: boolean
}

/** Общие ограничения для всех анимаций. */
export type FrameLimits = {
  /** Потолок частоты в эту минуту. */
  readonly fps: () => number
  /** Можно ли тратить кадры на движение, которого посетитель не вызывал. */
  readonly isIdleAllowed: boolean
}

/** Ступень качества. */
export type QualityLevel = {
  /** Точек канваса на CSS-пиксель, не больше. */
  readonly pixelRatio: number
  /** Сторона карты тени, доля от полной. */
  readonly shadowShare: number
  /** Раз во сколько кадров тень рисуется заново. */
  readonly shadowEvery: number
  /** Потолок частоты; под пальцем он не действует. */
  readonly fps: number
  readonly isIdleAllowed: boolean
}

/** Ступень на этом экране: номер в общей лестнице и действительная плотность. */
export type QualityStep = QualityLevel & { readonly level: number }

/** Нарисованный кадр для судьи. Время — миллисекунды. */
export type FrameReport = Pick<FrameInfo, 'fps' | 'isMoving'> & {
  readonly time: number
  /** Сколько прошло с прошлого кадра. */
  readonly duration: number
  readonly isHeld: boolean
}

/** Канвас, которым управляет лестница качества. */
export type AdjustableCanvas = {
  setPixelRatio: (pixelRatio: number) => void
  draw: (hasFreshShadow: boolean) => void
  /** Ждёт, пока видеокарта закончит кадр. */
  finish: () => void
  /** Сколько треугольников было в последнем кадре вместе с тенью. */
  readonly triangles: number
}

/** Лампа, у которой меняется размер карты тени. */
export type ShadowLamp = {
  /** Доля от полного размера. */
  setShadowShare: (share: number) => void
}

/** Из чего складывается цена кадра. */
export type FrameLoad = Pick<QualityLevel, 'pixelRatio'> & {
  /** Сторона карты тени, доля от полной; 0 — в этом кадре тень прежняя. */
  readonly shadowShare: number
  readonly triangles: number
}

/** Во сколько мс обходится кадр: постоянная часть, миллион точек и миллион треугольников. */
export type PhoneModel = {
  readonly script: number
  readonly megapixel: number
  readonly megatriangle: number
  /** С секунды `from` за `duration` секунд всё становится в `factor` раз дольше. */
  readonly heat: { readonly from: number; readonly duration: number; readonly factor: number } | null
}

/** Проверка руками: закреплённая ступень или телефон, который изображает компьютер. */
export type QualityRehearsal = {
  readonly level: number | null
  /** Тянет кадр, начатый в `from`, до длины, которая была бы на телефоне. */
  readonly holdFrame: (load: FrameLoad, from: number) => void
  /** Узнаёт о каждом кадре на экране. */
  readonly report: (step: QualityStep) => void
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
