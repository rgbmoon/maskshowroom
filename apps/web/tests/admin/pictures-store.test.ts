import { configure } from 'mobx'
import { describe, expect, it, vi } from 'vitest'

import { ApiRequestError } from '#src/api/api-request-error'
import { PICTURES_STATUS } from '#src/stores/admin/constants'
import { PicturesStore } from '#src/stores/admin/pictures'
import type { PictureSource } from '#src/stores/admin/types'
import type { SnapshotStore } from '#src/stores/snapshot'
import type { SnapshotResult } from '#src/stores/snapshot-types'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

import { createDeferred, settle } from './deferred'

configure({ enforceActions: 'always' })

const pictures = { preview: new Blob(['jpeg']), cutout: new Blob(['png']) }
const PREVIEW = { previewUrl: '/api/previews/1' }
const CUTOUT = { cutoutUrl: '/api/previews/2' }

const setup = () => {
  const shot = createDeferred<Parameters<SnapshotStore['take']>, SnapshotResult>()
  const preview = createDeferred<Parameters<PictureSource['setPreview']>, typeof PREVIEW>()
  const cutout = createDeferred<Parameters<PictureSource['setCutout']>, typeof CUTOUT>()
  const session = { notice: vi.fn() }
  const store = new PicturesStore(
    { take: shot.method },
    { setPreview: preview.method, setCutout: cutout.method },
    session
  )
  return { store, session, shots: shot.calls, previews: preview.calls, cutouts: cutout.calls }
}

/** Стор со снимками, которые уже отправляются. */
const setupSending = async () => {
  const context = setup()
  const taking = context.store.take('model', SHOWROOM_FIXTURE)
  context.shots[0].resolve({ pictures })
  await settle()
  return { ...context, taking }
}

describe('PicturesStore', () => {
  it('takes the pictures first, then sends both and answers with their addresses', async () => {
    const { store, shots, previews, cutouts } = setup()
    const taking = store.take('model', SHOWROOM_FIXTURE)
    expect(store).toMatchObject({ status: PICTURES_STATUS.taking, isActive: true })
    expect(previews).toHaveLength(0)

    shots[0].resolve({ pictures })
    await settle()
    expect(store).toMatchObject({ status: PICTURES_STATUS.sending, isActive: true })
    expect(previews[0].args.slice(0, 2)).toEqual(['model', pictures.preview])
    expect(cutouts[0].args.slice(0, 2)).toEqual(['model', pictures.cutout])

    previews[0].resolve(PREVIEW)
    await settle()
    expect(store.isActive).toBe(true)
    cutouts[0].resolve(CUTOUT)
    expect(await taking).toEqual({ ...PREVIEW, ...CUTOUT })
    expect(store).toMatchObject({ status: PICTURES_STATUS.ready, isActive: false, hasUnsent: false })
  })

  it('says why there is nothing to send', async () => {
    const { store, shots, previews } = setup()
    const taking = store.take('model', SHOWROOM_FIXTURE)
    shots[0].resolve({ problem: 'preview' })

    expect(await taking).toBeNull()
    expect(store).toMatchObject({ status: PICTURES_STATUS.failed, problem: { kind: 'preview' }, hasUnsent: false })
    expect(await store.resend()).toBeNull()
    expect(previews).toHaveLength(0)
  })

  it('keeps the pictures that were not sent and sends the same ones again', async () => {
    const { store, session, taking, shots, previews, cutouts } = await setupSending()
    previews[0].resolve(PREVIEW)
    cutouts[0].reject(new ApiRequestError('Network request failed'))

    expect(await taking).toBeNull()
    const failure = { reason: 'network', message: null, fields: [] }
    expect(store.problem).toEqual({ kind: 'not_sent', failure })
    expect(session.notice).toHaveBeenCalledWith(failure)

    const resending = store.resend()
    expect(store).toMatchObject({ problem: null, isActive: true })
    expect(await store.resend()).toBeNull()
    expect(previews[1].args.slice(0, 2)).toEqual(['model', pictures.preview])
    previews[1].resolve(PREVIEW)
    cutouts[1].resolve(CUTOUT)
    expect(await resending).toEqual({ ...PREVIEW, ...CUTOUT })
    expect(shots).toHaveLength(1)
  })

  it('cancels everything on reset and does not report a cancelled failure', async () => {
    const { store, session, taking, previews, cutouts } = await setupSending()

    store.reset()
    expect(previews[0].args[2].aborted).toBe(true)
    expect(cutouts[0].args[2].aborted).toBe(true)
    previews[0].reject(new ApiRequestError('Network request failed'))

    expect(await taking).toBeNull()
    expect(store).toMatchObject({ status: PICTURES_STATUS.idle, problem: null })
    expect(session.notice).not.toHaveBeenCalled()
  })

  it('answers only with the pictures of the last request', async () => {
    const { store, shots, previews } = setup()
    const first = store.take('first', SHOWROOM_FIXTURE)
    void store.take('second', SHOWROOM_FIXTURE)
    expect(shots[0].args[1].aborted).toBe(true)
    shots[1].resolve({ pictures })
    shots[0].resolve({ pictures })

    expect(await first).toBeNull()
    expect(previews.map(({ args: [id] }) => id)).toEqual(['second'])
  })
})
