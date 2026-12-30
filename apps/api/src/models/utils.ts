import type { IncomingMessage, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream/promises'

import type { Metadata } from 'sharp'

import { DomainError } from '#src/domain-error'
import type { StoredFile } from '#src/storage/types'

/** Есть ли в картинке место, где бывает имя автора: EXIF, XMP, IPTC или комментарий. */
export const hasImageTraces = ({ exif, xmp, iptc, comments }: Metadata): boolean =>
  [exif, xmp, iptc, comments].some((part) => part !== undefined && part.length > 0)

const tooLarge = (): DomainError => new DomainError('payload_too_large', 'The file is too large')

const interrupted = (): DomainError => new DomainError('validation_failed', 'The upload was interrupted')

/**
 * Читает тело запроса, которое само и есть файл. Заголовку `Content-Length` верит, только когда он признаётся в
 * превышении: остальное считает сам и сверх предела ничего не копит.
 */
export const readBody = async (request: IncomingMessage, maxBytes: number): Promise<Uint8Array> => {
  if (Number(request.headers['content-length'] ?? 0) > maxBytes) throw tooLarge()

  const chunks: Uint8Array[] = []
  let size = 0

  try {
    // Выход из обхода не закрывает запрос: остаток тела надо дочитать, иначе клиент может не получить ответ
    for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength
      if (size > maxBytes) break
      chunks.push(chunk)
    }
  } catch {
    throw interrupted()
  }

  if (size > maxBytes) {
    // Остаток читается и сразу выбрасывается, сколько он длится — ограничивает requestTimeout сервера
    request.resume()
    throw tooLarge()
  }
  if (!request.complete) throw interrupted()

  return Buffer.concat(chunks)
}

/** Клиент закрыл соединение раньше, чем получил файл. */
const isClientGone = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && String(error.code).startsWith('ERR_STREAM_')

/** Отдаёт файл потоком. Обрыв клиента закрывает файл, а ошибка чтения обрывает ответ: дописывать в него уже нечего. */
export const sendFile = async (
  response: ServerResponse,
  { stream, sizeBytes }: StoredFile,
  headers: Record<string, string>
): Promise<void> => {
  response.setHeaders(
    new Headers({ ...headers, 'Content-Length': String(sizeBytes), 'X-Content-Type-Options': 'nosniff' })
  )

  try {
    await pipeline(stream, response)
  } catch (error) {
    if (!isClientGone(error)) throw error
  } finally {
    // Клиент мог уйти ещё до начала отдачи, и тогда pipeline файл не закрывает. Брошенный файл уронил бы процесс
    stream.destroy()
  }
}
