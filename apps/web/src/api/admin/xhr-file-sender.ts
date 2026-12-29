import { inject, injectable } from 'inversify'

import { ApiRequestError } from '#src/api/api-request-error'
import type { RawAnswer } from '#src/api/types'
import { TOKENS } from '#src/tokens'

import type { FileSender, SendFileOptions, XhrWindow } from './types'

/** Отправляет файл через `XMLHttpRequest`: у `fetch` в браузере нет прогресса отправки. */
@injectable()
export class XhrFileSender implements FileSender {
  private readonly window: XhrWindow

  constructor(@inject(TOKENS.window) window: XhrWindow) {
    this.window = window
  }

  send(
    url: string,
    file: Blob,
    { method = 'POST', contentType, signal, onProgress }: SendFileOptions
  ): Promise<RawAnswer> {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted()

      const request = new this.window.XMLHttpRequest()
      const abort = () => request.abort()
      signal.addEventListener('abort', abort, { once: true })

      request.upload.onprogress = ({ loaded, total }) => {
        // До конца отправки доля остаётся меньше единицы, даже если округление говорит иначе
        if (total > 0 && loaded < total) onProgress?.(loaded / total)
      }
      request.upload.onload = () => onProgress?.(1)

      request.onload = () => resolve({ status: request.status, text: request.responseText })
      request.onerror = () => reject(new ApiRequestError('Network request failed'))
      request.onabort = () => reject(signal.reason as Error)
      request.onloadend = () => signal.removeEventListener('abort', abort)

      request.open(method, url)
      request.setRequestHeader('Accept', 'application/json')
      request.setRequestHeader('Content-Type', contentType)
      request.send(file)
    })
  }
}
