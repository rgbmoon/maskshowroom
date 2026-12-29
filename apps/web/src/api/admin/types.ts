import type { RawAnswer } from '#src/api/types'

export type SendFileOptions = {
  /** По умолчанию `POST`. */
  method?: 'POST' | 'PUT'
  contentType: string
  signal: AbortSignal
  /** Доля отправленного, от 0 до 1. Единица — файл ушёл целиком, ответа ещё нет. */
  onProgress?: (share: number) => void
}

/** Отправка файла с прогрессом. */
export type FileSender = {
  /** Отмена отклоняет промис причиной из `signal`, обрыв связи — `ApiRequestError` без кода ответа. */
  send: (url: string, file: Blob, options: SendFileOptions) => Promise<RawAnswer>
}

export type UploadOptions = Required<Pick<SendFileOptions, 'signal' | 'onProgress'>>

/** Та часть `window`, которая нужна для отправки файла. */
export type XhrWindow = { XMLHttpRequest: new () => XMLHttpRequest }

export type TitleProblem = 'empty' | 'too_long' | 'unprintable'
export type FileProblem = 'not_glb' | 'empty' | 'too_large'
