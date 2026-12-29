import { describe, expect, it, vi } from 'vitest'

import { AdminModelsApi } from '#src/api/admin/models'
import { XhrFileSender } from '#src/api/admin/xhr-file-sender'
import { UPLOADED_MODEL_FIXTURE, UPLOADED_PREVIEW_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

const FILE = new Blob(['glTF'])

/** Запрос, события которого выдаёт тест. */
class FakeXhr {
  static last: FakeXhr
  readonly upload: { onprogress?: (event: { loaded: number; total: number }) => void; onload?: () => void } = {}
  onload?: () => void
  onerror?: () => void
  onabort?: () => void
  onloadend?: () => void
  status = 0
  responseText = ''
  readonly open = vi.fn()
  readonly setRequestHeader = vi.fn()
  readonly send = vi.fn()
  readonly abort = vi.fn(() => {
    this.onabort?.()
    this.onloadend?.()
  })

  constructor() {
    FakeXhr.last = this
  }

  respond(status: number, text: string): void {
    this.status = status
    this.responseText = text
    this.onload?.()
    this.onloadend?.()
  }
}

const setup = () => {
  const controller = new AbortController()
  const onProgress = vi.fn()
  const api = new AdminModelsApi(new XhrFileSender({ XMLHttpRequest: FakeXhr as unknown as new () => XMLHttpRequest }))
  const upload = () => api.upload(FILE, { signal: controller.signal, onProgress })
  return { api, controller, onProgress, upload }
}

describe('XhrFileSender and AdminModelsApi', () => {
  it('sends the file as the body and reports a full share only after the last byte', async () => {
    const { onProgress, upload } = setup()
    const uploading = upload()
    const { last: xhr } = FakeXhr

    expect(xhr.open).toHaveBeenCalledWith('POST', '/api/admin/models')
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('Content-Type', 'model/gltf-binary')
    expect(xhr.send).toHaveBeenCalledWith(FILE)
    xhr.upload.onprogress?.({ loaded: 1, total: 4 })
    xhr.upload.onprogress?.({ loaded: 4, total: 4 })
    expect(onProgress.mock.calls).toEqual([[0.25]])
    xhr.upload.onload?.()
    expect(onProgress).toHaveBeenLastCalledWith(1)

    xhr.respond(201, JSON.stringify(UPLOADED_MODEL_FIXTURE))
    expect(await uploading).toEqual(UPLOADED_MODEL_FIXTURE)
  })

  it.each([
    { name: 'no body', status: 201, text: '' },
    { name: 'a body outside the contract', status: 201, text: '{"id":1}' },
    { name: 'a page of a proxy', status: 502, text: '<h1>Bad gateway</h1>' },
  ])('reports $name', async ({ status, text }) => {
    const { upload } = setup()
    const uploading = upload()
    FakeXhr.last.respond(status, text)

    await expect(uploading).rejects.toMatchObject({ name: 'ApiRequestError', status, code: null })
  })

  it('reports a lost connection without a status', async () => {
    const { upload } = setup()
    const uploading = upload()
    FakeXhr.last.onerror?.()

    await expect(uploading).rejects.toMatchObject({ name: 'ApiRequestError', status: null })
  })

  it('aborts the request and rejects with the reason of the signal', async () => {
    const { controller, upload } = setup()
    const uploading = upload()
    controller.abort()

    expect(FakeXhr.last.abort).toHaveBeenCalledTimes(1)
    await expect(uploading).rejects.toBe(controller.signal.reason)
  })

  it('replaces each picture at its own address and with its own type', async () => {
    const { api, controller } = setup()
    const sending = api.setPreview('model id', FILE, controller.signal)
    const { last: preview } = FakeXhr
    preview.upload.onload?.()
    preview.respond(200, JSON.stringify(UPLOADED_PREVIEW_FIXTURE))
    expect(await sending).toEqual(UPLOADED_PREVIEW_FIXTURE)
    expect(preview.open).toHaveBeenCalledWith('PUT', '/api/admin/models/model%20id/preview')
    expect(preview.setRequestHeader).toHaveBeenCalledWith('Content-Type', 'image/jpeg')

    void api.setCutout('model', FILE, controller.signal)
    expect(FakeXhr.last.open).toHaveBeenCalledWith('PUT', '/api/admin/models/model/cutout')
    expect(FakeXhr.last.setRequestHeader).toHaveBeenCalledWith('Content-Type', 'image/png')
  })
})
