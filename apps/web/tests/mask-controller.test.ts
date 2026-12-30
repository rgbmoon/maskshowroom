import { configure } from 'mobx'
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three'
import type { Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MaskController } from '#src/controllers/mask'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { ModelFile, ModelLoadOptions } from '#src/engine/types'
import { MASK_STATUS } from '#src/stores/constants'
import { MaskStore } from '#src/stores/mask'
import { MaskView } from '#src/views/mask'
import type { FitCorrection } from '#src/views/types'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { Showroom } from '@maskshowroom/contracts/showrooms'

configure({ enforceActions: 'always' })

type Load = ModelLoadOptions & { file: ModelFile; resolve: (model: Object3D) => void; reject: (error: Error) => void }

const showroomOf = (id: string): Showroom => ({
  ...SHOWROOM_FIXTURE,
  id,
  model: { ...SHOWROOM_FIXTURE.model, url: `/api/models/${id}` },
})

/** Модель и счётчик её освобождений. */
const createModel = () => {
  const model = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
  const disposed = vi.fn()
  model.geometry.addEventListener('dispose', disposed)
  return { model, disposed }
}

/** Загрузчик отвечает, когда скажет тест, и отмену нарочно не замечает. */
const setup = () => {
  const loads: Load[] = []
  const store = new MaskStore({ get: async (id) => showroomOf(id) })
  const view = new MaskView()
  const ticker = { invalidate: vi.fn() }
  const loader = {
    load: (file: ModelFile, options: ModelLoadOptions) =>
      new Promise<Object3D>((resolve, reject) => {
        loads.push({ file, ...options, resolve, reject })
      }),
  }
  const figure = { prepare: vi.fn(), wait: vi.fn(async (_signal: AbortSignal) => {}) }
  const wave = {
    settle: vi.fn(async (_signal: AbortSignal) => {}),
    wear: vi.fn((model: Object3D, fit: FitCorrection) => view.setModel(model, fit)),
  }
  const controller = new MaskController(store, loader, view, figure, wave, ticker)
  controller.mount()

  const isShown = (model: Object3D) => view.root.getObjectById(model.id) !== undefined
  return { loads, store, view, figure, wave, ticker, controller, isShown }
}

/** Даёт отработать цепочкам промисов. */
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe('MaskController', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads the chosen mask, reports the progress and shows the model', async () => {
    const { loads, store, ticker, isShown } = setup()
    const { model } = createModel()

    await store.select('a')
    expect(loads[0].file).toEqual(showroomOf('a').model)
    loads[0].onProgress?.(0.5)
    expect(store.progress).toBe(0.5)
    expect(ticker.invalidate).not.toHaveBeenCalled()

    loads[0].resolve(model)
    await settle()
    expect(store.status).toBe(MASK_STATUS.ready)
    expect(isShown(model)).toBe(true)
    expect(ticker.invalidate).toHaveBeenCalled()
  })

  it('waits for the figure to show the mask together with it', async () => {
    const { loads, store, figure, isShown } = setup()
    const { model } = createModel()
    let finishFigure = () => {}
    figure.wait.mockReturnValue(new Promise((resolve) => (finishFigure = resolve)))

    await store.select('a')
    loads[0].resolve(model)
    await settle()
    expect(store.status).toBe(MASK_STATUS.loading)
    expect(isShown(model)).toBe(false)

    finishFigure()
    await settle()
    expect(store.status).toBe(MASK_STATUS.ready)
    expect(isShown(model)).toBe(true)
  })

  it('frees the mask when another one is chosen while the figure is loading', async () => {
    const { loads, store, figure, isShown } = setup()
    const [first, second] = [createModel(), createModel()]
    let finishFigure = () => {}
    figure.wait.mockReturnValue(new Promise((resolve) => (finishFigure = resolve)))
    await store.select('a')
    loads[0].resolve(first.model)
    await store.select('b')
    loads[1].resolve(second.model)

    finishFigure()
    await settle()

    expect(first.disposed).toHaveBeenCalledTimes(1)
    expect(isShown(second.model)).toBe(true)
  })

  it('keeps a loaded mask off the stage until the last wave is over, and frees it when it is not needed', async () => {
    const { loads, store, wave, isShown } = setup()
    const [first, second] = [createModel(), createModel()]
    let finishWave = () => {}
    wave.settle.mockImplementation(() => new Promise((resolve) => (finishWave = resolve)))
    await store.select('a')
    loads[0].resolve(first.model)
    await settle()
    expect(store.status).toBe(MASK_STATUS.loading)
    expect(isShown(first.model)).toBe(false)

    await store.select('b')
    finishWave()
    await settle()
    expect(first.disposed).toHaveBeenCalledTimes(1)
    expect(isShown(first.model)).toBe(false)

    loads[1].resolve(second.model)
    await settle()
    finishWave()
    await settle()
    expect(isShown(second.model)).toBe(true)
  })

  it('shows only the last of several quick choices', async () => {
    const { loads, store, isShown } = setup()
    const models = [createModel(), createModel(), createModel()]
    for (const id of ['a', 'b', 'c']) await store.select(id)
    expect(loads.map(({ signal }) => signal.aborted)).toEqual([true, true, false])

    loads[2].resolve(models[2].model)
    await settle()
    // Опоздавшие: одна модель и одна ошибка
    loads[0].resolve(models[0].model)
    loads[1].reject(new Error('late'))
    await settle()

    expect(store).toMatchObject({ selectedId: 'c', status: MASK_STATUS.ready })
    expect(isShown(models[2].model)).toBe(true)
    expect(isShown(models[0].model)).toBe(false)
    expect(models[0].disposed).toHaveBeenCalledTimes(1)
    expect(models[2].disposed).not.toHaveBeenCalled()
  })

  it('aborts the load as soon as another mask is chosen', async () => {
    const { loads, store } = setup()
    await store.select('a')

    void store.select('b')

    expect(loads[0].signal.aborted).toBe(true)
  })

  it('keeps the previous mask until the next one is ready and when it fails', async () => {
    const { loads, store, isShown } = setup()
    const [first, second] = [createModel(), createModel()]
    await store.select('a')
    loads[0].resolve(first.model)
    await settle()

    await store.select('b')
    expect(isShown(first.model)).toBe(true)
    loads[1].reject(new ModelLoadError('broken', { status: 500 }))
    await settle()
    expect(store.status).toBe(MASK_STATUS.error)
    expect(isShown(first.model)).toBe(true)
    expect(first.disposed).not.toHaveBeenCalled()

    await store.retry()
    loads[2].resolve(second.model)
    await settle()
    expect(isShown(second.model)).toBe(true)
    expect(isShown(first.model)).toBe(false)
    expect(first.disposed).toHaveBeenCalledTimes(1)
  })

  it('reports an unexpected failure to the page, frees the new model and keeps the previous one', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { loads, store, isShown } = setup()
    const [first, broken] = [createModel(), createModel()]
    await store.select('a')
    loads[0].resolve(first.model)
    await settle()

    const failure = new Error('bug in the view')
    vi.spyOn(broken.model, 'getVertexPosition').mockImplementation(() => {
      throw failure
    })
    await store.select('b')
    loads[1].resolve(broken.model)
    await settle()

    expect(store.status).toBe(MASK_STATUS.error)
    expect(reportError.mock.calls).toEqual([[failure]])
    expect(broken.disposed).toHaveBeenCalledTimes(1)
    expect(isShown(broken.model)).toBe(false)
    expect(isShown(first.model)).toBe(true)
    expect(first.disposed).not.toHaveBeenCalled()
  })

  it('does not report a failed download to the page', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { loads, store } = setup()
    await store.select('a')

    loads[0].reject(new ModelLoadError('offline'))
    await settle()

    expect(store.status).toBe(MASK_STATUS.error)
    expect(reportError).not.toHaveBeenCalled()
  })

  it('asks for a new link when the file answers 403', async () => {
    const { loads, store } = setup()
    await store.select('a')

    loads[0].reject(new ModelLoadError('expired', { status: 403 }))
    await settle()
    expect(loads).toHaveLength(2)
    expect(store.status).toBe(MASK_STATUS.loading)

    loads[1].reject(new ModelLoadError('expired', { status: 403 }))
    await settle()
    expect(loads).toHaveLength(2)
    expect(store.status).toBe(MASK_STATUS.error)
  })

  it('aborts, frees the mask and stops listening when destroyed', async () => {
    const { loads, store, controller } = setup()
    const { model, disposed } = createModel()
    await store.select('a')
    loads[0].resolve(model)
    await settle()
    await store.select('b')

    controller.destroy()
    expect(loads[1].signal.aborted).toBe(true)
    expect(disposed).toHaveBeenCalledTimes(1)

    await store.select('c')
    expect(loads).toHaveLength(2)
  })

  it('moves the mask on the fly without loading it again', async () => {
    const { loads, store, view, ticker } = setup()
    store.preview(showroomOf('a'))
    loads[0].resolve(createModel().model)
    await settle()
    const setFit = vi.spyOn(view, 'setFit')
    ticker.invalidate.mockClear()

    const fit = { ...SHOWROOM_FIXTURE.fit, scale: 2 }
    store.setFit(fit)

    expect(setFit.mock.calls).toEqual([[fit]])
    expect(ticker.invalidate).toHaveBeenCalledTimes(1)
    expect(loads).toHaveLength(1)
  })

  it('shows the model with the fit changed while it was loading', async () => {
    const { loads, store, wave } = setup()
    const { model } = createModel()
    store.preview(showroomOf('a'))
    const fit = { ...SHOWROOM_FIXTURE.fit, scale: 2 }
    store.setFit(fit)
    loads[0].resolve(model)
    await settle()

    expect(wave.wear.mock.calls).toEqual([[model, fit]])
  })

  it('takes the mask off the stage and frees it when the store is cleared', async () => {
    const { loads, store, ticker, isShown } = setup()
    const { model, disposed } = createModel()
    store.preview(showroomOf('a'))
    loads[0].resolve(model)
    await settle()
    ticker.invalidate.mockClear()

    store.clear()

    expect(isShown(model)).toBe(false)
    expect(disposed).toHaveBeenCalledTimes(1)
    expect(ticker.invalidate).toHaveBeenCalledTimes(1)
  })
})
