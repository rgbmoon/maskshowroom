import { configure } from 'mobx'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CatalogStore } from '#src/stores/catalog'
import { CATALOG_STATUS } from '#src/stores/constants'
import { SHOWROOM_LIST_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { ShowroomList } from '@maskshowroom/contracts/showrooms'

configure({ enforceActions: 'always' })

const OTHER_LIST: ShowroomList = { items: SHOWROOM_LIST_FIXTURE.items.slice(1) }

/** Источник, ответы которого тест выдаёт сам и в любом порядке. Отмену он нарочно не замечает. */
const createSource = () => {
  const calls: {
    signal: AbortSignal
    resolve: (list: ShowroomList) => void
    reject: (error: Error) => void
  }[] = []
  const list = (signal: AbortSignal) =>
    new Promise<ShowroomList>((resolve, reject) => {
      calls.push({ signal, resolve, reject })
    })
  return { calls, list }
}

describe('CatalogStore', () => {
  // MobX предупреждает о записи мимо action через console.warn
  beforeEach(() => {
    vi.spyOn(console, 'warn')
  })
  afterEach(() => {
    expect(console.warn).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('goes from idle through loading to ready', async () => {
    const source = createSource()
    const store = new CatalogStore(source)
    expect(store.status).toBe(CATALOG_STATUS.idle)

    const loading = store.load()
    expect(store.status).toBe(CATALOG_STATUS.loading)

    source.calls[0].resolve(SHOWROOM_LIST_FIXTURE)
    await loading

    expect(store.status).toBe(CATALOG_STATUS.ready)
    expect(store.items).toEqual(SHOWROOM_LIST_FIXTURE.items)
  })

  it('reports an error and recovers on retry', async () => {
    const source = createSource()
    const store = new CatalogStore(source)

    const failing = store.load()
    source.calls[0].reject(new Error('offline'))
    await failing
    expect(store.status).toBe(CATALOG_STATUS.error)

    const retry = store.load()
    expect(store.status).toBe(CATALOG_STATUS.loading)
    source.calls[1].resolve(SHOWROOM_LIST_FIXTURE)
    await retry

    expect(store.status).toBe(CATALOG_STATUS.ready)
    expect(store.items).toEqual(SHOWROOM_LIST_FIXTURE.items)
  })

  it('opens the list once and asks for it again only after an error', async () => {
    const source = createSource()
    const store = new CatalogStore(source)

    const failing = store.open()
    await store.open()
    expect(source.calls).toHaveLength(1)
    source.calls[0].reject(new Error('offline'))
    await failing

    const loading = store.open()
    source.calls[1].resolve(SHOWROOM_LIST_FIXTURE)
    await loading
    await store.open()
    expect(source.calls).toHaveLength(2)

    const [first] = SHOWROOM_LIST_FIXTURE.items
    expect(store.find(first.id)).toEqual(first)
    expect(store.find('unknown')).toBeUndefined()
  })

  it('aborts the previous load and ignores its late answer', async () => {
    const source = createSource()
    const store = new CatalogStore(source)

    const first = store.load()
    const second = store.load()
    expect(source.calls[0].signal.aborted).toBe(true)
    expect(source.calls[1].signal.aborted).toBe(false)

    source.calls[0].resolve(SHOWROOM_LIST_FIXTURE)
    await first
    expect(store.status).toBe(CATALOG_STATUS.loading)

    source.calls[1].resolve(OTHER_LIST)
    await second
    expect(store.status).toBe(CATALOG_STATUS.ready)
    expect(store.items).toEqual(OTHER_LIST.items)
  })

  it('ignores a late failure of the previous load', async () => {
    const source = createSource()
    const store = new CatalogStore(source)

    const first = store.load()
    const second = store.load()
    source.calls[1].resolve(OTHER_LIST)
    await second
    source.calls[0].reject(new Error('offline'))
    await first

    expect(store.status).toBe(CATALOG_STATUS.ready)
    expect(store.items).toEqual(OTHER_LIST.items)
  })
})
