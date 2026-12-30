import { configure } from 'mobx'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MASK_STATUS, STAGE_STATUS } from '#src/stores/constants'
import { MaskStore } from '#src/stores/mask'
import type { MaskContent } from '#src/stores/types'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { Showroom } from '@maskshowroom/contracts/showrooms'

configure({ enforceActions: 'always' })

const A: Showroom = { ...SHOWROOM_FIXTURE, id: 'a' }
const B: Showroom = { ...SHOWROOM_FIXTURE, id: 'b' }
const PREVIEW: MaskContent = {
  model: SHOWROOM_FIXTURE.model,
  fit: SHOWROOM_FIXTURE.fit,
  roomColor: SHOWROOM_FIXTURE.roomColor,
}

/** Источник, ответы которого тест выдаёт сам и в любом порядке. Отмену он нарочно не замечает. */
const createStore = ({ isTouchDevice = false } = {}) => {
  const calls: {
    id: string
    signal: AbortSignal
    resolve: (showroom: Showroom) => void
    reject: (error: Error) => void
  }[] = []
  const store = new MaskStore(
    {
      get: (id, signal) =>
        new Promise((resolve, reject) => {
          calls.push({ id, signal, resolve, reject })
        }),
    },
    isTouchDevice
  )
  return { store, calls }
}

/** Стор, в котором данные маски пришли и модель грузится. */
const createLoading = async () => {
  const { store, calls } = createStore()
  const selecting = store.select(A.id)
  calls[0].resolve(A)
  await selecting
  return { store, calls }
}

describe('MaskStore', () => {
  // MobX предупреждает о записи мимо action через console.warn
  beforeEach(() => {
    vi.spyOn(console, 'warn')
  })
  afterEach(() => {
    expect(console.warn).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('goes from idle through loading to ready', async () => {
    const { store, calls } = createStore()
    expect(store.status).toBe(MASK_STATUS.idle)

    const selecting = store.select(A.id)
    expect(store).toMatchObject({ selectedId: A.id, status: MASK_STATUS.loading, showroom: null })
    calls[0].resolve(A)
    await selecting
    expect(store).toMatchObject({ status: MASK_STATUS.loading, progress: 0 })
    expect(store.showroom).toBe(A)

    store.reportProgress(A, 0.456)
    expect(store.progress).toBe(0.45)
    store.reportReady(A)
    expect(store.status).toBe(MASK_STATUS.ready)
  })

  it('aborts the previous request and ignores its late answers', async () => {
    const { store, calls } = createStore()
    const first = store.select(A.id)
    const second = store.select(B.id)
    const third = store.select(A.id)
    expect(calls.map(({ signal }) => signal.aborted)).toEqual([true, true, false])

    calls[0].resolve(A)
    calls[1].reject(new Error('offline'))
    await Promise.all([first, second])
    expect(store).toMatchObject({ selectedId: A.id, status: MASK_STATUS.loading, showroom: null })

    calls[2].resolve(A)
    await third
    expect(store.showroom).toBe(A)
  })

  it('ignores the reports about the previous choice', async () => {
    const { store, calls } = await createLoading()
    const selecting = store.select(B.id)
    calls[1].resolve(B)
    await selecting

    store.reportProgress(A, 1)
    store.reportReady(A)
    store.reportError(A)
    await store.reportExpired(A)

    expect(store).toMatchObject({ status: MASK_STATUS.loading, progress: 0 })
    expect(store.showroom).toBe(B)
    expect(calls).toHaveLength(2)
  })

  it('does not reload the mask that is already chosen', async () => {
    const { store, calls } = await createLoading()
    await store.select(A.id)
    store.reportReady(A)
    await store.select(A.id)
    await store.retry()

    expect(calls).toHaveLength(1)
    expect(store.status).toBe(MASK_STATUS.ready)
  })

  it('recovers on retry after a failed request and after a failed model', async () => {
    const { store, calls } = createStore()
    const selecting = store.select(A.id)
    calls[0].reject(new Error('offline'))
    await selecting
    expect(store.status).toBe(MASK_STATUS.error)

    const firstRetry = store.retry()
    expect(store.status).toBe(MASK_STATUS.loading)
    calls[1].resolve(A)
    await firstRetry
    store.reportError(A)
    expect(store.status).toBe(MASK_STATUS.error)

    const secondRetry = store.retry()
    const renewed = { ...A }
    calls[2].resolve(renewed)
    await secondRetry
    store.reportReady(renewed)
    expect(store.status).toBe(MASK_STATUS.ready)
  })

  it('keeps the mask on screen while the next one is loading and when it fails', async () => {
    const { store, calls } = await createLoading()
    expect(store.shown).toBeNull()
    store.reportReady(A)
    expect(store.shown).toBe(A)

    const selecting = store.select(B.id)
    calls[1].resolve(B)
    await selecting
    expect(store.shown).toBe(A)
    store.reportError(B)
    expect(store.shown).toBe(A)

    store.setStage(STAGE_STATUS.failed)
    expect(store.shown).toBeNull()
  })

  it('remembers the mask that failed and takes the choice back to the one on screen', async () => {
    const { store, calls } = await createLoading()
    store.reportReady(A)
    const selecting = store.select(B.id)
    calls[1].reject(new Error('offline'))
    await selecting
    expect(store).toMatchObject({ status: MASK_STATUS.error, selectedId: B.id, shownId: A.id, failedId: B.id })

    // Возврат ничего не загружает и об отказе не забывает
    await store.select(A.id)
    expect(calls).toHaveLength(2)
    expect(store).toMatchObject({ status: MASK_STATUS.ready, selectedId: A.id, failedId: B.id })
    expect(store.shown).toBe(A)

    void store.retry()
    expect(calls).toHaveLength(3)
    expect(store).toMatchObject({ status: MASK_STATUS.loading, selectedId: B.id, failedId: null })
  })

  it('drops the next mask when the one on screen is chosen again', async () => {
    const { store, calls } = await createLoading()
    store.reportReady(A)
    const selecting = store.select(B.id)
    await store.select(A.id)

    expect(calls[1].signal.aborted).toBe(true)
    calls[1].resolve(B)
    await selecting
    expect(store).toMatchObject({ status: MASK_STATUS.ready, selectedId: A.id, showroom: null, failedId: null })
    expect(store.shown).toBe(A)
  })

  it('renews an expired link once per choice', async () => {
    const { store, calls } = await createLoading()

    const renewing = store.reportExpired(A)
    expect(store.status).toBe(MASK_STATUS.loading)
    const renewed = { ...A }
    calls[1].resolve(renewed)
    await renewing
    expect(store.showroom).toBe(renewed)

    await store.reportExpired(renewed)
    expect(store.status).toBe(MASK_STATUS.error)
    expect(calls).toHaveLength(2)

    // Повтор посетителя снова имеет право на одно обновление
    const retry = store.retry()
    const again = { ...A }
    calls[2].resolve(again)
    await retry
    void store.reportExpired(again)
    expect(store.status).toBe(MASK_STATUS.loading)
    expect(calls).toHaveLength(4)
  })

  it('gives a phone the lighter copy, also with a renewed link', async () => {
    const { store, calls } = createStore({ isTouchDevice: true })
    const selecting = store.select(A.id)
    calls[0].resolve(A)
    await selecting
    expect(store.showroom).toEqual({ ...A, model: A.lightModel })

    const lightModel = { ...A.lightModel!, url: '/api/models/renewed' }
    const renewing = store.reportExpired(store.showroom!)
    calls[1].resolve({ ...A, lightModel })
    await renewing
    expect(store.showroom?.model).toBe(lightModel)
  })

  it('gives a phone the full mask when there is no lighter copy', async () => {
    const { store, calls } = createStore({ isTouchDevice: true })
    const selecting = store.select(A.id)
    calls[0].resolve({ ...A, lightModel: null })
    await selecting

    expect(store.showroom?.model).toBe(A.model)
  })

  it.each([STAGE_STATUS.unsupported, STAGE_STATUS.failed])('loads nothing when the stage is %s', async (stage) => {
    const { store, calls } = createStore()
    void store.select(A.id)

    store.setStage(stage)
    expect(calls[0].signal.aborted).toBe(true)
    await store.select(B.id)

    expect(store).toMatchObject({ canShow: false, selectedId: null, status: MASK_STATUS.idle })
    expect(calls).toHaveLength(1)
  })

  it('previews a model without a public record and drops the chosen mask', async () => {
    const { store, calls } = createStore()
    void store.select(A.id)
    store.preview(PREVIEW)
    expect(calls[0].signal.aborted).toBe(true)
    expect(store).toMatchObject({ selectedId: null, status: MASK_STATUS.loading, showroom: PREVIEW })

    store.reportReady(store.showroom!)
    expect(store).toMatchObject({ status: MASK_STATUS.ready, shown: PREVIEW })
  })

  it('tells a repeated preview from the previous one', () => {
    const { store } = createStore()
    store.preview(PREVIEW)
    const first = store.showroom!
    store.preview(PREVIEW)

    store.reportError(first)
    expect(store.status).toBe(MASK_STATUS.loading)
  })

  it('has no way to renew the link of a preview', async () => {
    const { store, calls } = createStore()
    store.preview(PREVIEW)
    await store.reportExpired(store.showroom!)

    expect(store.status).toBe(MASK_STATUS.error)
    expect(calls).toHaveLength(0)
  })

  it('changes the fit without a new load and forgets it with the next mask', async () => {
    const { store } = createStore()
    store.preview(PREVIEW)
    const { showroom } = store
    const fit = { ...PREVIEW.fit, scale: 2 }
    store.setFit(fit)
    expect(store.fit).toBe(fit)
    expect(store.showroom).toBe(showroom)

    store.preview(PREVIEW)
    expect(store.fit).toBeNull()
    store.setFit(fit)
    void store.select(A.id)
    expect(store.fit).toBeNull()
  })

  it('gives the page the previous color until the wave is over', async () => {
    const { store } = await createLoading()
    store.reportReady(store.showroom!)
    expect(store.shownTitle).toBe(SHOWROOM_FIXTURE.title)
    expect(store.pageColor).toBe(SHOWROOM_FIXTURE.roomColor)

    store.setWave({ x: 0, y: 0, radius: 0, from: '#aa5533', to: SHOWROOM_FIXTURE.roomColor })
    expect(store.pageColor).toBe('#aa5533')
    store.setWave(null)
    expect(store.pageColor).toBe(SHOWROOM_FIXTURE.roomColor)

    store.clear()
    expect(store).toMatchObject({ shownTitle: null, pageColor: null })
  })

  it('clears the stage and ignores the late reports', () => {
    const { store } = createStore()
    store.preview(PREVIEW)
    const showroom = store.showroom!
    store.reportReady(showroom)
    store.clear()
    store.reportReady(showroom)

    expect(store).toMatchObject({ showroom: null, shown: null, shownId: null, fit: null, status: MASK_STATUS.idle })
  })
})
