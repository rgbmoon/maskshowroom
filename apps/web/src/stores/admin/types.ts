import type { AuthApi } from '#src/api/admin/auth'
import type { AdminModelsApi } from '#src/api/admin/models'
import type { AdminShowroomsApi } from '#src/api/admin/showrooms'
import type { TitleProblem } from '#src/api/admin/types'
import type { ApiRequestError } from '#src/api/api-request-error'
import type { SnapshotProblem } from '#src/stores/snapshot-types'

import type {
  FAILURE_REASON,
  FIT_FIELDS,
  LOAD_STATUS,
  PICTURES_STATUS,
  PREVIEW_VERSION,
  SESSION_STATUS,
  UPLOAD_STATUS,
} from './constants'

export type { FileProblem, TitleProblem } from '#src/api/admin/types'

export type SessionStatus = (typeof SESSION_STATUS)[keyof typeof SESSION_STATUS]
export type LoadStatus = (typeof LOAD_STATUS)[keyof typeof LOAD_STATUS]
export type PreviewVersion = (typeof PREVIEW_VERSION)[keyof typeof PREVIEW_VERSION]
export type PicturesStatus = (typeof PICTURES_STATUS)[keyof typeof PICTURES_STATUS]
export type UploadStatus = (typeof UPLOAD_STATUS)[keyof typeof UPLOAD_STATUS]

export type FailureReason = NonNullable<ApiRequestError['code']> | (typeof FAILURE_REASON)[keyof typeof FAILURE_REASON]

/** Отказ сервера: текст по причине выбирает интерфейс. */
export type Failure = {
  readonly reason: FailureReason
  /** Сообщение сервера; `null`, если он не ответил по контракту. */
  readonly message: string | null
  /** Пути полей, которые не прошли проверку. */
  readonly fields: readonly string[]
}

export type SessionSource = Pick<AuthApi, 'me' | 'login' | 'logout'>
export type Credentials = Parameters<SessionSource['login']>[0]

export type ShowroomListSource = Pick<AdminShowroomsApi, 'list' | 'delete'>
export type ShowroomItem = Awaited<ReturnType<ShowroomListSource['list']>>['items'][number]

/** Шоурум, об удалении которого спросили. */
export type Deletion = Pick<ShowroomItem, 'id' | 'title'> & {
  readonly isRunning: boolean
  readonly failure: Failure | null
}

/** Что случилось с шоурумом перед показом списка. */
export type ListNotice = { readonly kind: 'created' | 'deleted'; readonly title: string }

export type ModelSource = Pick<AdminModelsApi, 'upload'>
export type UploadedModel = Awaited<ReturnType<ModelSource['upload']>>

export type EditorSource = Pick<AdminShowroomsApi, 'get' | 'create' | 'update'>
export type SavedShowroom = Awaited<ReturnType<EditorSource['get']>>

export type PictureSource = Pick<AdminModelsApi, 'setPreview' | 'setCutout'>

/** Адреса картинок маски на сайте; `null` — картинки нет. */
export type PictureUrls = Pick<SavedShowroom, 'previewUrl' | 'cutoutUrl'>

/** Почему у маски нет новых картинок: их не вышло снять или отправить. */
export type PicturesProblem =
  { readonly kind: SnapshotProblem } | { readonly kind: 'not_sent'; readonly failure: Failure }

/** Что сервер нашёл и исправил в модели. */
export type ModelReport = NonNullable<UploadedModel['report']>

/** Одно число посадки: множитель или координата по оси. */
export type FitField = { readonly part: 'scale' | 'offset' | 'rotation'; readonly axis: 0 | 1 | 2 }
export type FitKey = keyof typeof FIT_FIELDS

/** `missing` — файла нет, `uploading` — он ещё не загружен, `gone` — сервер удалил неиспользованную модель. */
export type ModelProblem = 'missing' | 'uploading' | 'gone'

/** Ошибки полей формы. */
export type EditorProblems = { readonly title: TitleProblem | null; readonly model: ModelProblem | null }
