import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, request as httpRequest } from 'node:http'
import type { ClientRequest, IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'

import { afterEach, describe, expect, it } from 'vitest'

import { readBody, sendFile } from '#src/models/utils'
import { DiskStorage } from '#src/storage/disk-storage'

const LIMIT = 100_000

describe('файлы по HTTP', () => {
  let server: Server | undefined

  /** Сервер на один запрос. Итог обработчика приходит в `result`. */
  const serve = async <T>(handle: (request: IncomingMessage, response: ServerResponse) => Promise<T>) => {
    const listener = createServer()
    const result = new Promise<T>((resolve, reject) => {
      listener.on('request', (request, response) => {
        handle(request, response).then(resolve, reject)
      })
    })
    // Отказ проверяет сам тест, иногда позже ответа
    result.catch(() => undefined)
    server = listener.listen(0, '127.0.0.1')
    await once(server, 'listening')

    return { result, port: (server.address() as AddressInfo).port }
  }

  const open = (port: number, headers = {}, method = 'POST'): ClientRequest => {
    const client = httpRequest({ host: '127.0.0.1', port, method, headers })
    client.on('error', () => undefined)
    return client
  }

  const responseOf = async (client: ClientRequest): Promise<IncomingMessage> => {
    const [response] = (await once(client, 'response')) as [IncomingMessage]
    return response
  }

  /** Отвечает так же, как приложение: итогом чтения. */
  const serveBody = () =>
    serve(async (request, response) => {
      try {
        const body = await readBody(request, LIMIT)
        response.end()
        return body
      } catch (error) {
        response.writeHead(413).end()
        throw error
      }
    })

  afterEach(() => {
    server?.closeAllConnections()
    server?.close()
  })

  it('читает тело целиком, в том числе ровно на пределе', async () => {
    const { result, port } = await serveBody()
    const sent = Buffer.alloc(LIMIT, 'mask')

    open(port).end(sent)

    expect(Buffer.compare(await result, sent)).toBe(0)
  })

  it('отказывает по Content-Length, не дожидаясь тела', async () => {
    const { result, port } = await serveBody()
    const client = open(port, { 'Content-Length': LIMIT + 1 })

    client.flushHeaders()

    expect((await responseOf(client)).statusCode).toBe(413)
    await expect(result).rejects.toMatchObject({ code: 'payload_too_large' })
  })

  it('без Content-Length считает сам, отказывает посреди тела, и клиент получает ответ', async () => {
    const { result, port } = await serveBody()
    const client = open(port, { 'Transfer-Encoding': 'chunked' })

    // Тело не закончено: ответ приходит, хотя клиент ещё шлёт
    for (let i = 0; i < 3; i++) client.write(Buffer.alloc(LIMIT / 2))

    expect((await responseOf(client)).statusCode).toBe(413)
    await expect(result).rejects.toMatchObject({ code: 'payload_too_large' })

    // Остаток читается и выбрасывается: соединение не зависает
    client.end(Buffer.alloc(LIMIT * 20))
    await once(client, 'finish')
  })

  it('обрыв загрузки — отказ, а не короткий файл', async () => {
    const { result, port } = await serveBody()
    const client = open(port, { 'Content-Length': 1000 })

    client.write(Buffer.alloc(500))
    await once(server!, 'request')
    client.destroy()

    await expect(result).rejects.toMatchObject({ code: 'validation_failed' })
  })

  it('отдаёт файл с длиной и nosniff', async () => {
    const content = Buffer.from('content')
    const { result, port } = await serve((_request, response) =>
      sendFile(response, { stream: Readable.from([content]), sizeBytes: content.byteLength }, { 'X-Kind': 'mask' })
    )
    const client = open(port)
    client.end()
    const response = await responseOf(client)

    expect(response.headers).toMatchObject({
      'content-length': '7',
      'x-content-type-options': 'nosniff',
      'x-kind': 'mask',
    })
    expect(await buffer(response)).toEqual(content)
    await result
  })

  it('уход клиента закрывает файл и не считается ошибкой', async () => {
    // Бесконечный файл: сам он не кончится
    const stream = new Readable({ read: () => void stream.push(Buffer.alloc(64 * 1024)) })
    const { result, port } = await serve((_request, response) =>
      sendFile(response, { stream, sizeBytes: Number.MAX_SAFE_INTEGER }, {})
    )
    const client = open(port)
    client.end()
    await responseOf(client)
    client.destroy()

    await expect(result).resolves.toBeUndefined()
    expect(stream.destroyed).toBe(true)
  })

  it('файл закрывается, даже если клиент ушёл раньше начала отдачи или прислал HEAD', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'send-'))
    const storage = new DiskStorage(directory)
    const sha256 = await storage.save(new Uint8Array(LIMIT))

    try {
      for (const method of ['GET', 'HEAD']) {
        const file = (await storage.open(sha256))!
        const { result, port } = await serve(async (request, response) => {
          if (method === 'GET') {
            request.socket.destroy()
            await once(response, 'close')
          }
          await sendFile(response, file, {})
        })
        const client = open(port, {}, method)
        client.on('response', (response) => response.resume())
        client.end()

        await expect(result, method).resolves.toBeUndefined()
        // Незакрытый файл уронил бы процесс при сборке мусора
        await expect.poll(() => file.stream.closed, { message: method }).toBe(true)
        server?.closeAllConnections()
        server?.close()
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('ошибка чтения посередине обрывает ответ', async () => {
    let reads = 0
    const failure = Object.assign(new Error('read failed'), { code: 'EIO' })
    const stream = new Readable({
      read: () => {
        reads += 1
        if (reads === 1) stream.push(Buffer.from('start'))
        else setTimeout(() => stream.destroy(failure), 20)
      },
    })
    const { result, port } = await serve((_request, response) => sendFile(response, { stream, sizeBytes: 1000 }, {}))
    const client = open(port)
    client.end()
    const response = await responseOf(client)
    let received = ''
    response.on('data', (chunk: Buffer) => (received += chunk.toString()))

    await expect(once(response, 'end')).rejects.toMatchObject({ code: 'ECONNRESET' })
    await expect(result).rejects.toBe(failure)
    expect(received).toBe('start')
  })
})
