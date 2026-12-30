import { configure, observable, runInAction } from 'mobx'
import type { Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FIGURE_URL, FIGURE_WAIT } from '#src/controllers/constants'
import { FigureController } from '#src/controllers/figure'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { ModelFile, ModelLoadOptions } from '#src/engine/types'
import type { MaskContent } from '#src/stores/types'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import { createPalette } from '#src/utils/palette'
import { FigureView } from '#src/views/figure'
import { RoomView } from '#src/views/room'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

import { createFigure } from './fixtures/figure'

configure({ enforceActions: 'always' })

type Load = ModelLoadOptions & { file: ModelFile; resolve: (model: Object3D) => void; reject: (error: Error) => void }

const settle = () => new Promise((resolve) => setImmediate(resolve))

const setup = ({ isTouchDevice = false } = {}) => {
  const loads: Load[] = []
  const loader = {
    load: (file: ModelFile, options: ModelLoadOptions) =>
      new Promise<Object3D>((resolve, reject) => {
        loads.push({ file, ...options, resolve, reject })
      }),
  }
  const store = observable<{ shown: MaskContent | null }>({ shown: null }, {}, { deep: false })
  const [view, room] = [new FigureView(), new RoomView()]
  const setSoles = vi.spyOn(room, 'setSoles')
  const updates = new Set<(delta: number) => void>()
  const invalidate = vi.fn()
  const ticker = {
    invalidate,
    // Обещание то же, что у `invalidate`: будет кадр
    renew: vi.fn(() => {
      invalidate()
    }),
    isIdleAllowed: true,
    add: (update: (delta: number) => void) => {
      updates.add(update)
      return () => updates.delete(update)
    },
  }
  /** Выдаёт кадры, пока их просят, но не дольше `seconds`. */
  const run = (seconds: number) => {
    for (let time = 0; time < seconds && updates.size > 0; time += 0.1) for (const update of updates) update(0.1)
  }
  const page = { matchMedia: () => Object.assign(new EventTarget(), { matches: true }) as unknown as MediaQueryList }
  const gestures = { watchPointer: () => () => {} }
  const camera = { view: { turn: 0, zoom: 0, face: { x: 0, y: 0 }, height: 900 } }
  // Здесь фигура стоит: движение проверяет figure-motion.test.ts
  const controller = new FigureController(
    store,
    loader,
    view,
    room,
    ticker,
    isTouchDevice,
    { turn: 0, tilt: 0, zoom: 0 },
    gestures,
    camera,
    page
  )
  controller.mount()

  const colorOf = (model: Object3D) =>
    `#${(model.getObjectByName('body') as Mesh<never, MeshStandardMaterial>).material.color.getHexString()}`
  /** Ждёт фигуру так, как её ждёт готовая маска. */
  const wait = (signal = new AbortController().signal) => controller.wait(signal)
  const isVisible = (model: Object3D) => model.getObjectByName('body')!.visible
  const show = (roomColor: string | null) =>
    runInAction(() => (store.shown = roomColor === null ? null : { ...SHOWROOM_FIXTURE, roomColor }))
  return { loads, view, ticker, updates, run, controller, setSoles, colorOf, isVisible, wait, show }
}

/** Фигура и счётчик её освобождений. */
const createCounted = () => {
  const model = createFigure()
  const disposed = vi.fn()
  ;(model.getObjectByName('body') as Mesh).geometry.addEventListener('dispose', disposed)
  return { model, disposed }
}

describe('FigureController', () => {
  it('warns that the frame with a new mask is not like the others', () => {
    const { ticker, show } = setup()
    expect(ticker.renew).not.toHaveBeenCalled()

    show('#c08a70')
    expect(ticker.renew).toHaveBeenCalledOnce()

    show(null)
    expect(ticker.renew).toHaveBeenCalledOnce()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    { isTouchDevice: false, url: FIGURE_URL.desktop },
    { isTouchDevice: true, url: FIGURE_URL.touch },
  ])('takes the light model on a touch screen: $isTouchDevice', ({ isTouchDevice, url }) => {
    const { loads } = setup({ isTouchDevice })

    expect(loads.map(({ file }) => file.url)).toEqual([url])
  })

  it('stays out of sight until the first mask and takes the color of its room', async () => {
    const { loads, ticker, setSoles, colorOf, isVisible, wait, show } = setup()
    const { model } = createCounted()
    loads[0].resolve(model)
    await wait()
    expect(isVisible(model)).toBe(false)
    expect(colorOf(model)).toBe(createPalette(NEUTRAL_ROOM_COLOR).figure)
    ticker.invalidate.mockClear()

    show('#c08a70')

    expect(isVisible(model)).toBe(true)
    expect(colorOf(model)).toBe(createPalette('#c08a70').figure)
    expect(setSoles.mock.lastCall?.[0]).toHaveLength(2)
    expect(ticker.invalidate).toHaveBeenCalled()
  })

  it('loads the figure once, whatever happens to the masks', async () => {
    const { loads, controller, isVisible, wait, show } = setup()
    const { model, disposed } = createCounted()
    loads[0].resolve(model)
    await wait()

    for (const color of ['#c08a70', '#7090c0', null, '#c08a70']) {
      controller.prepare()
      await wait()
      show(color)
    }

    expect(loads).toHaveLength(1)
    expect(isVisible(model)).toBe(true)
    expect(disposed).not.toHaveBeenCalled()
  })

  it('does not hold the mask after a failure and tries again with the next one', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { loads, controller, isVisible, wait, show } = setup()
    const waiting = wait()
    expect(loads).toHaveLength(1)

    loads[0].reject(new ModelLoadError('offline'))
    await waiting
    show('#c08a70')
    expect(reportError).not.toHaveBeenCalled()

    const { model } = createCounted()
    controller.prepare()
    const again = wait()
    loads[1].resolve(model)
    await again
    show('#7090c0')
    expect(isVisible(model)).toBe(true)
  })

  it('lets the mask go alone after a while and comes with one of the next masks', async () => {
    const { loads, updates, run, setSoles, isVisible, wait, show } = setup()
    const { model } = createCounted()
    const first = vi.fn()
    const waiting = wait().then(first)

    run(FIGURE_WAIT - 0.5)
    await settle()
    expect(first).not.toHaveBeenCalled()
    run(1)
    await waiting
    show('#c08a70')
    // Кадры больше не нужны, и следующая маска уже не ждёт
    expect(updates.size).toBe(0)
    await wait()

    // Под маской, которая уже на экране, фигура не возникает
    loads[0].resolve(model)
    await settle()
    expect(isVisible(model)).toBe(false)
    expect(setSoles.mock.lastCall?.[0]).toEqual([])

    show('#7090c0')
    expect(isVisible(model)).toBe(true)
    expect(setSoles.mock.lastCall?.[0]).toHaveLength(2)
    expect(loads).toHaveLength(1)
  })

  it('stops waiting as soon as the figure is here or the mask is cancelled', async () => {
    const { loads, updates, wait } = setup()
    const cancelled = new AbortController()
    const [first, second] = [wait(cancelled.signal), wait()]
    expect(updates.size).toBe(2)

    cancelled.abort()
    await first
    expect(updates.size).toBe(1)

    loads[0].resolve(createFigure())
    await second
    expect(updates.size).toBe(0)
  })

  it('does not wait for a mask cancelled before', async () => {
    const { updates, wait } = setup()

    await wait(AbortSignal.abort())

    expect(updates.size).toBe(0)
  })

  it('reports a broken model to the page and frees it', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { loads, wait } = setup()
    const { model, disposed } = createCounted()
    model.getObjectByName('hips')!.name = 'other'

    loads[0].resolve(model)
    await wait()

    expect(reportError).toHaveBeenCalledOnce()
    expect(disposed).toHaveBeenCalledOnce()
  })

  it('aborts the load and frees a late model when destroyed', async () => {
    const { loads, view, controller } = setup()
    const { model, disposed } = createCounted()

    controller.destroy()
    loads[0].resolve(model)
    await settle()

    expect(loads[0].signal.aborted).toBe(true)
    expect(disposed).toHaveBeenCalledOnce()
    expect(view.root.getObjectById(model.id)).toBeUndefined()
  })

  it('frees the figure and takes its shadows off the floor when destroyed', async () => {
    const { loads, controller, setSoles, wait, show } = setup()
    const { model, disposed } = createCounted()
    loads[0].resolve(model)
    await wait()
    show('#c08a70')

    controller.destroy()

    expect(disposed).toHaveBeenCalledOnce()
    expect(setSoles).toHaveBeenLastCalledWith([])
  })
})
