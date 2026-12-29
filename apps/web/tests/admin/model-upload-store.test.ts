import { configure } from 'mobx'
import { describe, expect, it, vi } from 'vitest'

import { ApiRequestError } from '#src/api/api-request-error'
import { UPLOAD_STATUS } from '#src/stores/admin/constants'
import { ModelUploadStore } from '#src/stores/admin/model-upload'
import type { ModelSource, UploadedModel } from '#src/stores/admin/types'
import { MODEL_MAX_BYTES } from '@maskshowroom/contracts/constants'
import { UPLOADED_MODEL_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

import { createDeferred, settle } from './deferred'

configure({ enforceActions: 'always' })

const FILE = new File(['glTF'], 'mask.glb')

const setup = () => {
  const upload = createDeferred<Parameters<ModelSource['upload']>, UploadedModel>()
  const session = { confirm: vi.fn(async (_signal: AbortSignal) => {}), notice: vi.fn() }
  const store = new ModelUploadStore({ upload: upload.method }, session)
  return { store, session, uploads: upload.calls }
}

describe('ModelUploadStore', () => {
  it('goes from sending through processing to the model', async () => {
    const { store, uploads } = setup()
    const uploading = store.start(FILE)
    await settle()
    expect(store).toMatchObject({ status: UPLOAD_STATUS.sending, progress: 0, fileName: 'mask.glb', isActive: true })

    const [file, { onProgress }] = uploads[0].args
    expect(file).toBe(FILE)
    onProgress(0.999)
    expect(store).toMatchObject({ status: UPLOAD_STATUS.sending, progress: 0.99 })
    onProgress(1)
    expect(store.status).toBe(UPLOAD_STATUS.processing)

    uploads[0].resolve(UPLOADED_MODEL_FIXTURE)
    expect(await uploading).toBe(UPLOADED_MODEL_FIXTURE)
    expect(store).toMatchObject({ status: UPLOAD_STATUS.idle, failure: null })
  })

  it.each([
    { name: 'another format', file: new File(['x'], 'mask.gltf'), problem: 'not_glb' },
    { name: 'an empty file', file: new File([], 'MASK.GLB'), problem: 'empty' },
    { name: 'a large file', file: { name: 'mask.glb', size: MODEL_MAX_BYTES + 1 } as File, problem: 'too_large' },
  ])('does not send $name', async ({ file, problem }) => {
    const { store, session, uploads } = setup()

    expect(await store.start(file)).toBeNull()

    expect(store).toMatchObject({ problem, isActive: false, canRetry: false })
    expect(uploads).toHaveLength(0)
    expect(session.confirm).not.toHaveBeenCalled()
  })

  it('takes only the last of several files', async () => {
    const { store, uploads } = setup()
    const first = store.start(FILE)
    await settle()
    const second = store.start(FILE)
    await settle()
    expect(uploads.map(({ args: [, { signal }] }) => signal.aborted)).toEqual([true, false])

    uploads[0].args[1].onProgress(1)
    uploads[0].resolve(UPLOADED_MODEL_FIXTURE)
    expect(await first).toBeNull()
    expect(store.status).toBe(UPLOAD_STATUS.sending)

    uploads[1].resolve(UPLOADED_MODEL_FIXTURE)
    expect(await second).toBe(UPLOADED_MODEL_FIXTURE)
  })

  it('forgets a cancelled upload, whatever comes later', async () => {
    const { store, session, uploads } = setup()
    const uploading = store.start(FILE)
    await settle()

    store.cancel()
    expect(uploads[0].args[1].signal.aborted).toBe(true)
    uploads[0].reject(new ApiRequestError('Sign in first', { status: 401, code: 'unauthorized' }))

    expect(await uploading).toBeNull()
    expect(store).toMatchObject({ status: UPLOAD_STATUS.idle, failure: null })
    expect(session.notice).not.toHaveBeenCalled()
  })

  it('does not send the file when the session has ended or the upload was cancelled during the check', async () => {
    const { store, session, uploads } = setup()
    session.confirm.mockRejectedValueOnce(new ApiRequestError('Sign in first', { status: 401, code: 'unauthorized' }))
    await store.start(FILE)
    expect(store.failure?.reason).toBe('unauthorized')
    expect(session.notice).toHaveBeenCalledWith(store.failure)

    const uploading = store.start(FILE)
    store.cancel()
    await uploading
    expect(uploads).toHaveLength(0)
  })

  it('repeats the same file only when that can help', async () => {
    const { store, uploads } = setup()
    void store.start(FILE)
    await settle()
    uploads[0].reject(new ApiRequestError('Damaged', { status: 422, code: 'model_corrupted' }))
    await settle()
    expect(store.canRetry).toBe(false)
    expect(await store.retry()).toBeNull()

    void store.start(FILE)
    await settle()
    uploads[1].reject(new ApiRequestError('Cannot read JSON', { status: 201 }))
    await settle()
    expect(store).toMatchObject({ canRetry: true, failure: { reason: 'bad_answer' } })
    const retry = store.retry()
    await settle()
    expect(uploads[2].args[0]).toBe(FILE)
    uploads[2].resolve(UPLOADED_MODEL_FIXTURE)
    expect(await retry).toBe(UPLOADED_MODEL_FIXTURE)
  })
})
