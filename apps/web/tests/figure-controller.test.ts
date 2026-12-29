import { configure, observable, runInAction } from 'mobx'
import type { Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FIGURE_URL } from '#src/controllers/constants'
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

const setup = ({ isTouch = false } = {}) => {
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
  const ticker = { invalidate: vi.fn() }
  const window = { matchMedia: (query: string) => ({ matches: isTouch && query.includes('coarse') }) as MediaQueryList }
  const controller = new FigureController(store, loader, view, room, ticker, window)
  controller.mount()

  const colorOf = (model: Object3D) =>
    `#${(model.getObjectByName('body') as Mesh<never, MeshStandardMaterial>).material.color.getHexString()}`
  const show = (roomColor: string | null) =>
    runInAction(() => (store.shown = roomColor === null ? null : { ...SHOWROOM_FIXTURE, roomColor }))
  return { loads, view, ticker, controller, setSoles, colorOf, show }
}

/** Фигура и счётчик её освобождений. */
const createCounted = () => {
  const model = createFigure()
  const disposed = vi.fn()
  ;(model.getObjectByName('body') as Mesh).geometry.addEventListener('dispose', disposed)
  return { model, disposed }
}

describe('FigureController', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    { isTouch: false, url: FIGURE_URL.desktop },
    { isTouch: true, url: FIGURE_URL.touch },
  ])('takes the light model on a touch screen: $isTouch', ({ isTouch, url }) => {
    const { loads } = setup({ isTouch })

    expect(loads.map(({ file }) => file.url)).toEqual([url])
  })

  it('stays out of sight until the first mask and takes the color of its room', async () => {
    const { loads, controller, ticker, setSoles, colorOf, show } = setup()
    const { model } = createCounted()
    loads[0].resolve(model)
    await controller.prepare()
    expect(model.visible).toBe(false)
    expect(colorOf(model)).toBe(createPalette(NEUTRAL_ROOM_COLOR).figure)
    ticker.invalidate.mockClear()

    show('#c08a70')

    expect(model.visible).toBe(true)
    expect(colorOf(model)).toBe(createPalette('#c08a70').figure)
    expect(setSoles.mock.lastCall?.[0]).toHaveLength(2)
    expect(ticker.invalidate).toHaveBeenCalled()
  })

  it('loads the figure once, whatever happens to the masks', async () => {
    const { loads, controller, show } = setup()
    const { model, disposed } = createCounted()
    loads[0].resolve(model)
    await controller.prepare()

    for (const color of ['#c08a70', '#7090c0', null, '#c08a70']) {
      show(color)
      await controller.prepare()
    }

    expect(loads).toHaveLength(1)
    expect(model.visible).toBe(true)
    expect(disposed).not.toHaveBeenCalled()
  })

  it('does not hold the mask after a failure and tries again with the next one', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { loads, controller, show } = setup()
    const waiting = controller.prepare()
    expect(loads).toHaveLength(1)

    loads[0].reject(new ModelLoadError('offline'))
    await waiting
    show('#c08a70')
    expect(reportError).not.toHaveBeenCalled()

    const { model } = createCounted()
    const again = controller.prepare()
    loads[1].resolve(model)
    await again
    expect(model.visible).toBe(true)
  })

  it('reports a broken model to the page and frees it', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { loads, controller } = setup()
    const { model, disposed } = createCounted()
    model.getObjectByName('hips')!.name = 'other'

    loads[0].resolve(model)
    await controller.prepare()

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
    const { loads, controller, setSoles, show } = setup()
    const { model, disposed } = createCounted()
    loads[0].resolve(model)
    await controller.prepare()
    show('#c08a70')

    controller.destroy()

    expect(disposed).toHaveBeenCalledOnce()
    expect(setSoles).toHaveBeenLastCalledWith([])
  })
})
