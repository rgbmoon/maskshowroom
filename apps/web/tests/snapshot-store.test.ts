import { configure } from 'mobx'
import { describe, expect, it } from 'vitest'

import { STAGE_STATUS } from '#src/stores/constants'
import { SnapshotStore } from '#src/stores/snapshot'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

configure({ enforceActions: 'always' })

const PICTURES = { preview: new Blob(['jpeg']), cutout: new Blob(['png']) }

const setup = () => {
  const abort = new AbortController()
  return {
    store: new SnapshotStore(),
    abort,
    take: (store: SnapshotStore) => store.take(SHOWROOM_FIXTURE, abort.signal),
  }
}

describe('SnapshotStore', () => {
  it('passes the request to the stage and the pictures back', async () => {
    const { store, take } = setup()
    const taking = take(store)
    expect(store.request).toEqual(SHOWROOM_FIXTURE)

    store.report(store.request!, { pictures: PICTURES })

    expect(await taking).toEqual({ pictures: PICTURES })
    expect(store.request).toBeNull()
  })

  it('does not give the pictures of a cancelled request to the next one', async () => {
    const { store, abort, take } = setup()
    const first = take(store)
    const cancelled = store.request!
    abort.abort()
    const second = store.take(SHOWROOM_FIXTURE, new AbortController().signal)
    await expect(first).rejects.toBe(abort.signal.reason)

    store.report(cancelled, { pictures: PICTURES })
    store.reportProblem(store.request!, 'preview')

    expect(await second).toEqual({ problem: 'preview' })
  })

  it.each([STAGE_STATUS.unsupported, STAGE_STATUS.failed])('answers at once when the stage is %s', async (status) => {
    const { store, take } = setup()
    const waiting = take(store)

    store.setStage(status)

    expect(await waiting).toEqual({ problem: 'no_3d' })
    expect(await take(store)).toEqual({ problem: 'no_3d' })
    expect(store.request).toBeNull()
  })

  it('keeps waiting while the stage is starting', async () => {
    const { store, take } = setup()
    const waiting = take(store)

    store.setStage(STAGE_STATUS.ready)
    store.report(store.request!, { pictures: PICTURES })

    expect(await waiting).toEqual({ pictures: PICTURES })
  })
})
