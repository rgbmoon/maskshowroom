import type { FitField } from './types'

/** `failed` — узнать, есть ли сессия, не получилось. */
export const SESSION_STATUS = {
  unknown: 'unknown',
  signedIn: 'signedIn',
  signedOut: 'signedOut',
  failed: 'failed',
} as const

/** Какую версию маски показывает предпросмотр. */
export const PREVIEW_VERSION = { desktop: 'desktop', phone: 'phone' } as const

export const LOAD_STATUS = {
  loading: 'loading',
  ready: 'ready',
  failed: 'failed',
} as const

/** `sending` — файл уходит на сервер, `processing` — сервер его обрабатывает. */
export const UPLOAD_STATUS = {
  idle: 'idle',
  sending: 'sending',
  processing: 'processing',
  failed: 'failed',
} as const

/** `taking` — сцена снимает маску, `sending` — снимки уходят на сервер. */
export const PICTURES_STATUS = {
  idle: 'idle',
  taking: 'taking',
  sending: 'sending',
  ready: 'ready',
  failed: 'failed',
} as const

/** Причины отказа, у которых нет кода в контракте: ответа не было или он пришёл не по контракту. */
export const FAILURE_REASON = {
  network: 'network',
  badAnswer: 'bad_answer',
} as const

/** Коды ответа HTTP, понятные и без тела: его мог подменить прокси перед сервером. */
export const REASON_BY_STATUS = new Map([
  [401, 'unauthorized'],
  [413, 'payload_too_large'],
  [429, 'too_many_requests'],
] as const)

/** Числа посадки в порядке осей: X вбок, Y вверх, Z вперёд. */
export const FIT_FIELDS = {
  scale: { part: 'scale', axis: 0 },
  offsetX: { part: 'offset', axis: 0 },
  offsetY: { part: 'offset', axis: 1 },
  offsetZ: { part: 'offset', axis: 2 },
  rotationX: { part: 'rotation', axis: 0 },
  rotationY: { part: 'rotation', axis: 1 },
  rotationZ: { part: 'rotation', axis: 2 },
} as const satisfies Record<string, FitField>

/** Отказы, после которых тот же файл есть смысл отправить ещё раз. */
export const RETRYABLE_UPLOAD_REASONS: ReadonlySet<string> = new Set([
  FAILURE_REASON.network,
  FAILURE_REASON.badAnswer,
  'validation_failed',
  'too_many_requests',
  'unauthorized',
  'internal',
])
