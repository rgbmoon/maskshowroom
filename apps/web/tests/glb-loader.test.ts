import { Box3, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GlbLoader } from '#src/engine/glb-loader'
import { ModelLoadError } from '#src/engine/model-load-error'
import { disposeObject } from '#src/engine/utils'
import type { Fetch } from '#src/types'

import { createGlb } from './fixtures/glb'
import { createPng } from './fixtures/images'

const URL = '/api/models/test'

/** Картинка браузера, в Node её нет. Помнит, закрыли ли её. */
class FakeImageBitmap {
  static readonly created: FakeImageBitmap[] = []
  readonly width = 4
  readonly height = 4
  closed = 0

  constructor() {
    FakeImageBitmap.created.push(this)
  }

  close(): void {
    this.closed += 1
  }
}

const respond =
  (body: BodyInit | null, status = 200): Fetch =>
  async () =>
    new Response(body, { status })

const load = (
  fetch: Fetch,
  { sizeBytes = 1, controller = new AbortController(), onProgress = (_share: number) => {} } = {}
) => new GlbLoader(fetch).load({ url: URL, sizeBytes }, { signal: controller.signal, onProgress })

/** Ошибка, которой заканчивается загрузка. */
const failureOf = (loading: Promise<unknown>): Promise<unknown> =>
  loading.then(
    () => expect.fail('The load must fail'),
    (error: unknown) => error
  )

const createTextured = () =>
  createGlb({
    color: { mimeType: 'image/png', data: createPng(4, [200, 60, 40]) },
    normal: { mimeType: 'image/png', data: createPng(4, [128, 128, 255]) },
  })

describe('GlbLoader', () => {
  let decodeImage: () => Promise<FakeImageBitmap>

  beforeEach(() => {
    FakeImageBitmap.created.length = 0
    decodeImage = async () => new FakeImageBitmap()
    vi.stubGlobal('self', globalThis)
    vi.stubGlobal('ImageBitmap', FakeImageBitmap)
    vi.stubGlobal('createImageBitmap', () => decodeImage())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    { name: 'a plain model', compressed: false },
    { name: 'a model packed the way the server does it', compressed: true },
  ])('reads $name', async ({ compressed }) => {
    const glb = createGlb({ size: [0.4, 0.2, 0.1], center: [1, 2, 3], segments: 9, compressed })

    const model = await load(respond(glb))

    const box = new Box3().setFromObject(model, true)
    const [size, center] = [box.getSize(new Vector3()), box.getCenter(new Vector3())]
    expect(size.distanceTo(new Vector3(0.4, 0.2, 0.1))).toBeLessThan(1e-4)
    expect(center.distanceTo(new Vector3(1, 2, 3))).toBeLessThan(1e-4)
  })

  it('reports the downloaded share', async () => {
    const glb = createGlb()
    const half = glb.length / 2
    const body = new ReadableStream({
      start(stream) {
        stream.enqueue(new Uint8Array(glb.subarray(0, half)))
        stream.enqueue(new Uint8Array(glb.subarray(half)))
        stream.close()
      },
    })
    const shares: number[] = []

    await load(respond(body), { sizeBytes: glb.length, onProgress: (share) => shares.push(share) })

    expect(shares).toEqual([0.5, 1])
  })

  it.each([403, 500])('reports the HTTP status %i', async (status) => {
    const error = await failureOf(load(respond('{}', status)))

    expect(error).toBeInstanceOf(ModelLoadError)
    expect(error).toMatchObject({ status })
  })

  it.each([
    { name: 'a network failure', fetch: () => Promise.reject(new TypeError('Failed to fetch')) },
    { name: 'a file that is not a model', fetch: respond('<!doctype html>') },
    { name: 'a cut file', fetch: respond(createGlb().subarray(0, 200)) },
  ])('reports $name', async ({ fetch }) => {
    const error = await failureOf(load(fetch))

    expect(error).toBeInstanceOf(ModelLoadError)
    expect(error).toMatchObject({ status: null })
  })

  it('knows that it is busy until the last model is ready or refused', async () => {
    const answers: ((response: Response) => void)[] = []
    const loader = new GlbLoader(() => new Promise((resolve) => answers.push(resolve)))
    const { signal } = new AbortController()
    const [good, bad] = [loader.load({ url: URL }, { signal }), failureOf(loader.load({ url: URL }, { signal }))]
    expect(loader.isLoading).toBe(true)

    answers[1](new Response(null, { status: 500 }))
    await bad
    expect(loader.isLoading).toBe(true)

    answers[0](new Response(createGlb()))
    await good
    expect(loader.isLoading).toBe(false)
  })

  it('stops the download on abort', async () => {
    const controller = new AbortController()
    const loading = load(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason as Error))
        }),
      { controller }
    )

    controller.abort()

    expect(await failureOf(loading)).toBe(controller.signal.reason)
  })

  it('frees everything when aborted in the middle of parsing', async () => {
    const controller = new AbortController()
    decodeImage = async () => {
      controller.abort()
      return new FakeImageBitmap()
    }

    const error = await failureOf(load(respond(createTextured()), { controller }))

    expect(error).toBe(controller.signal.reason)
    expect(FakeImageBitmap.created.map(({ closed }) => closed)).toEqual([1, 1])
  })

  it('frees the decoded images when another one is broken', async () => {
    // GLTFLoader пишет о битой картинке в консоль сам
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let count = 0
    decodeImage = async () => {
      count += 1
      if (count === 1) throw new Error('broken image')
      return new FakeImageBitmap()
    }

    const error = await failureOf(load(respond(createTextured())))

    expect(error).toBeInstanceOf(ModelLoadError)
    expect(FakeImageBitmap.created.map(({ closed }) => closed)).toEqual([1])
  })

  it('closes every image of a disposed model once', async () => {
    const model = await load(respond(createTextured()))
    expect(FakeImageBitmap.created.map(({ closed }) => closed)).toEqual([0, 0])

    disposeObject(model)

    expect(FakeImageBitmap.created.map(({ closed }) => closed)).toEqual([1, 1])
  })
})
