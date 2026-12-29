import { describe, expect, it } from 'vitest'

import { ApiRequestError } from '#src/api/api-request-error'
import { HttpClient } from '#src/api/http-client'
import type { Fetch } from '#src/api/types'
import { NOT_FOUND_FIXTURE, VALIDATION_FAILED_FIXTURE } from '@maskshowroom/contracts/fixtures/errors'
import { SHOWROOM_LIST_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import { showroomListSchema } from '@maskshowroom/contracts/showrooms'

const get = (fetch: Fetch, signal = new AbortController().signal) =>
  new HttpClient(fetch).get('/api/showrooms', showroomListSchema, signal)

const respond =
  (body: string, status = 200): Fetch =>
  async () =>
    new Response(body, { status })

/** Ошибка, которой заканчивается запрос. */
const failureOf = (request: Promise<unknown>): Promise<unknown> =>
  request.then(
    () => expect.fail('The request must fail'),
    (error: unknown) => error
  )

describe('HttpClient', () => {
  it('returns the parsed body and passes the path and the signal to fetch', async () => {
    const { signal } = new AbortController()
    const calls: [string, RequestInit][] = []

    const list = await get(async (url, init) => {
      calls.push([url, init])
      return new Response(JSON.stringify(SHOWROOM_LIST_FIXTURE))
    }, signal)

    expect(list).toEqual(SHOWROOM_LIST_FIXTURE)
    expect(calls).toHaveLength(1)
    expect(calls[0][0]).toBe('/api/showrooms')
    expect(calls[0][1].signal).toBe(signal)
  })

  it('throws the status and the code of an error from the contract', async () => {
    const error = await failureOf(get(respond(JSON.stringify(NOT_FOUND_FIXTURE), 404)))

    expect(error).toBeInstanceOf(ApiRequestError)
    expect(error).toMatchObject({ status: 404, code: NOT_FOUND_FIXTURE.code, message: NOT_FOUND_FIXTURE.message })
  })

  it.each([
    { name: 'an error body outside the contract', body: '{"oops":true}', status: 500 },
    { name: 'an error page instead of JSON', body: '<h1>Bad gateway</h1>', status: 502 },
    { name: 'a successful body outside the contract', body: '{"items":"none"}', status: 200 },
    { name: 'a successful body that is not JSON', body: '<!doctype html>', status: 200 },
  ])('reports $name', async ({ body, status }) => {
    const error = await failureOf(get(respond(body, status)))

    expect(error).toBeInstanceOf(ApiRequestError)
    expect(error).toMatchObject({ status, code: null })
  })

  it('reports a network failure without a status', async () => {
    const cause = new TypeError('Failed to fetch')

    const error = await failureOf(get(() => Promise.reject(cause)))

    expect(error).toBeInstanceOf(ApiRequestError)
    expect(error).toMatchObject({ status: null, code: null, cause })
  })

  it('rethrows the abort of a pending request as is', async () => {
    const controller = new AbortController()
    const request = get(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason as Error))
        }),
      controller.signal
    )

    controller.abort()
    const error = await failureOf(request)

    expect(error).toBe(controller.signal.reason)
    expect(error).toMatchObject({ name: 'AbortError' })
  })

  it('rethrows the abort that happens while the body is being read', async () => {
    const controller = new AbortController()

    const error = await failureOf(
      get(async () => {
        const body = new ReadableStream({
          pull(stream) {
            controller.abort()
            stream.error(controller.signal.reason)
          },
        })
        return new Response(body)
      }, controller.signal)
    )

    expect(error).toBe(controller.signal.reason)
  })

  it('sends the body as JSON and reads the refused fields', async () => {
    const calls: [string, RequestInit][] = []
    const client = new HttpClient(async (url, init) => {
      calls.push([url, init])
      return new Response(JSON.stringify(VALIDATION_FAILED_FIXTURE), { status: 400 })
    })
    const { signal } = new AbortController()

    const error = await failureOf(client.request('POST', '/api/x', showroomListSchema, { signal, body: { title: '' } }))

    expect(calls[0][1]).toMatchObject({
      method: 'POST',
      body: '{"title":""}',
      headers: { 'Content-Type': 'application/json' },
    })
    expect(error).toMatchObject({ code: 'validation_failed', fields: VALIDATION_FAILED_FIXTURE.fields })
  })

  it('accepts an answer without a body only for a command', async () => {
    const client = new HttpClient(async () => new Response(null, { status: 204 }))
    const { signal } = new AbortController()

    await expect(client.command('DELETE', '/api/x', { signal })).resolves.toBeUndefined()
    await expect(client.get('/api/x', showroomListSchema, signal)).rejects.toMatchObject({ status: 204, code: null })
  })
})
