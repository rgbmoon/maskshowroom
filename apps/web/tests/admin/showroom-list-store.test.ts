import { configure } from 'mobx'
import { describe, expect, it, vi } from 'vitest'

import { ApiRequestError } from '#src/api/api-request-error'
import { LOAD_STATUS } from '#src/stores/admin/constants'
import { ShowroomListStore } from '#src/stores/admin/showroom-list'
import type { ShowroomListSource } from '#src/stores/admin/types'
import { ADMIN_SHOWROOM_LIST_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { AdminShowroomList } from '@maskshowroom/contracts/showrooms'

import { createDeferred, settle } from './deferred'

configure({ enforceActions: 'always' })

const [first, second] = ADMIN_SHOWROOM_LIST_FIXTURE.items

const setup = () => {
  const list = createDeferred<Parameters<ShowroomListSource['list']>, AdminShowroomList>()
  const remove = createDeferred<Parameters<ShowroomListSource['delete']>, void>()
  const session = { notice: vi.fn() }
  const store = new ShowroomListStore({ list: list.method, delete: remove.method }, session)
  return { store, session, list: list.calls, remove: remove.calls }
}

const setupLoaded = async () => {
  const context = setup()
  void context.store.load()
  context.list[0].resolve(ADMIN_SHOWROOM_LIST_FIXTURE)
  await settle()
  return context
}

describe('ShowroomListStore', () => {
  it('shows only the answer to the last load', async () => {
    const { store, list } = setup()
    void store.load()
    void store.load()
    expect(list.map(({ args: [signal] }) => signal.aborted)).toEqual([true, false])

    list[1].resolve({ items: [second] })
    list[0].resolve(ADMIN_SHOWROOM_LIST_FIXTURE)
    await settle()
    expect(store.items).toEqual([second])
  })

  it('reports a failed load to the session, but not a cancelled one', async () => {
    const { store, session, list } = setup()
    const unauthorized = new ApiRequestError('Sign in first', { status: 401, code: 'unauthorized' })
    void store.load()
    store.leave()
    list[0].reject(unauthorized)
    await settle()
    expect(session.notice).not.toHaveBeenCalled()

    void store.load()
    list[1].reject(unauthorized)
    await settle()
    expect(store.status).toBe(LOAD_STATUS.failed)
    expect(session.notice).toHaveBeenCalledWith(expect.objectContaining({ reason: 'unauthorized' }))
  })

  it('deletes once, only after a confirmation', async () => {
    const { store, remove } = await setupLoaded()
    store.askDeletion(first)
    store.cancelDeletion()
    await store.confirmDeletion()
    expect(remove).toHaveLength(0)

    store.askDeletion(first)
    void store.confirmDeletion()
    void store.confirmDeletion()
    // Начатое не отменить
    store.cancelDeletion()
    expect(store.deletion?.isRunning).toBe(true)
    expect(remove.map(({ args: [id] }) => id)).toEqual([first.id])

    remove[0].resolve()
    await settle()
    expect(store).toMatchObject({ deletion: null, notice: { kind: 'deleted', title: first.title } })
    expect(store.items).toEqual([second])
  })

  it('keeps the question open after a failure and takes "not found" for success', async () => {
    const { store, remove } = await setupLoaded()
    store.askDeletion(first)
    void store.confirmDeletion()
    remove[0].reject(new ApiRequestError('Network request failed'))
    await settle()
    expect(store.deletion).toMatchObject({ isRunning: false, failure: { reason: 'network' } })
    expect(store.items).toHaveLength(2)

    void store.confirmDeletion()
    remove[1].reject(new ApiRequestError('Not found', { status: 404, code: 'not_found' }))
    await settle()
    expect(store.deletion).toBeNull()
    expect(store.items).toEqual([second])
  })
})
