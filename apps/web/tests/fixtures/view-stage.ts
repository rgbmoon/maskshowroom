import { observable, runInAction } from 'mobx'
import { Vector3 } from 'three'

import { CameraController } from '#src/controllers/camera'
import { FACE_HEIGHT } from '#src/controllers/constants'
import { StageGestures } from '#src/engine/stage-gestures'
import { Ticker } from '#src/engine/ticker'
import type { MaskContent } from '#src/stores/types'
import { ViewStore } from '#src/stores/view'
import { LightView } from '#src/views/light'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

type EventFields = Record<string, unknown> & { time: number }

/** Событие с полями, которые в браузере заполняет он сам. */
const createEvent = (type: string, { time, ...fields }: EventFields): Event => {
  const event = new Event(type, { cancelable: true })
  for (const [name, value] of Object.entries({ ...fields, timeStamp: time })) {
    Object.defineProperty(event, name, { value })
  }
  return event
}

/** Отступ сцены от левого края страницы. */
export const STAGE_LEFT = 20

/** Хост канваса без браузера. */
class FakeElement extends EventTarget {
  readonly captured: number[] = []

  setPointerCapture(id: number): void {
    this.captured.push(id)
  }

  /** Сцена не всегда стоит в углу страницы. */
  getBoundingClientRect() {
    return { left: STAGE_LEFT, top: 0 }
  }
}

/** Элемент, окно и указатели, которыми водит тест. Время — миллисекунды, его ведёт сам тест. */
export const createHands = () => {
  const element = new FakeElement()
  const window = new EventTarget()
  const clock = { time: 1000 }
  const places = new Map<number, { x: number; y: number }>()

  const send = (type: string, id: number, fields: Record<string, unknown> = {}) => {
    const { x, y } = places.get(id) ?? { x: 0, y: 0 }
    const event = createEvent(type, {
      time: clock.time,
      pointerId: id,
      pointerType: 'touch',
      button: 0,
      buttons: 1,
      clientX: x,
      clientY: y,
      ...fields,
    })
    element.dispatchEvent(event)
    // В браузере событие всплывает до окна
    if (type === 'pointermove') window.dispatchEvent(event)
    return event
  }
  /** Мышь над страницей, кнопка не нажата. */
  const hover = (type: string, x: number, y: number, fields = {}) =>
    window.dispatchEvent(
      createEvent(type, {
        time: clock.time,
        pointerType: 'mouse',
        clientX: x,
        clientY: y,
        relatedTarget: null,
        ...fields,
      })
    )

  return {
    element: element as unknown as HTMLElement,
    captured: element.captured,
    window: window as unknown as Pick<Window, 'addEventListener'>,
    clock,
    send,
    blur: () => window.dispatchEvent(new Event('blur')),
    down: (x: number, y: number, id = 1, fields = {}) => {
      places.set(id, { x, y })
      return send('pointerdown', id, fields)
    },
    move: (x: number, y: number, id = 1, fields = {}) => {
      places.set(id, { x, y })
      return send('pointermove', id, fields)
    },
    hover: (x: number, y: number) => hover('pointermove', x, y),
    /** Курсор ушёл на другой элемент или, без него, со страницы. */
    leave: (relatedTarget: object | null = null) => hover('pointerout', 0, 0, { relatedTarget }),
    up: (id = 1) => send('pointerup', id, { buttons: 0 }),
    wheel: (deltaY: number, fields = {}) => {
      const event = createEvent('wheel', { time: clock.time, deltaY, deltaMode: 0, ctrlKey: false, ...fields })
      element.dispatchEvent(event)
      return event
    },
    /** Щипок на трекпаде в Safari. */
    trackpad: (type: 'gesturestart' | 'gesturechange' | 'gestureend', scale: number) => {
      const event = createEvent(type, { time: clock.time, scale })
      element.dispatchEvent(event)
      return event
    },
  }
}

const MASK: MaskContent = SHOWROOM_FIXTURE

/** Камера с настоящими жестами, стором и тикером: тест водит пальцами и выдаёт кадры. */
export const createViewStage = ({ width = 1440, height = 900, isMaskShown = true, isReduced = false } = {}) => {
  const hands = createHands()
  const { clock } = hands
  const motion = Object.assign(new EventTarget(), { matches: isReduced })

  let next: ((time: number) => void) | null = null
  const window = {
    document: Object.assign(new EventTarget(), { hidden: false }),
    requestAnimationFrame: (callback: (time: number) => void) => {
      next = callback
      return 1
    },
    cancelAnimationFrame: () => {
      next = null
    },
    matchMedia: (query: string) =>
      (query.includes('reduced-motion') ? motion : { matches: false }) as unknown as MediaQueryList,
  }
  const ticker = new Ticker(window)
  const mask = observable<{ shown: MaskContent | null }>({ shown: isMaskShown ? MASK : null }, {}, { deep: false })
  const store = new ViewStore()
  const light = new LightView(false)
  const gestures = new StageGestures(hands.element, hands.window)
  const controller = new CameraController(store, mask, gestures, light, ticker, window)
  const { camera, turntable } = controller

  let drawn = 0
  ticker.start(() => {
    drawn += 1
  })
  controller.mount()
  controller.resize(width, height)

  /** Выдаёт один кадр через `ms`; `false` — кадра никто не ждёт. */
  const frame = (ms = 1000 / 60): boolean => {
    clock.time += ms
    const callback = next
    next = null
    callback?.(clock.time)
    return callback !== null
  }
  /** Выдаёт кадры, пока их просят, и возвращает их число. */
  const settle = (ms?: number): number => {
    for (let count = 0; count < 2000; count++) if (!frame(ms)) return count
    throw new Error('The scene never stops')
  }
  settle()

  const project = (x: number, y: number, z = 0) => {
    camera.updateMatrixWorld()
    return new Vector3(x, FACE_HEIGHT + y, z).project(camera)
  }

  return {
    ...hands,
    motion,
    page: window,
    ticker,
    mask,
    gestures,
    store,
    light,
    controller,
    camera,
    frame,
    settle,
    project,
    drawn: () => drawn,
    turn: () => turntable.rotation.y,
    tilt: () => -camera.rotation.x,
    /** Высота кадра у лица, метры. */
    frameHeight: () => 2 / (project(0, 0.01).y - project(0, -0.01).y) / 50,
    /** Переключает `prefers-reduced-motion` в настройках системы. */
    reduceMotion: (matches: boolean) => {
      motion.matches = matches
      motion.dispatchEvent(new Event('change'))
    },
    /** Прячет вкладку или показывает снова. */
    hidePage: (hidden: boolean) => {
      window.document.hidden = hidden
      window.document.dispatchEvent(new Event('visibilitychange'))
    },
    show: (isShown: boolean) => runInAction(() => (mask.shown = isShown ? { ...MASK } : null)),
  }
}
