import type {
  Failure,
  FailureReason,
  FileProblem,
  ModelProblem,
  PicturesProblem,
  TitleProblem,
} from '#src/stores/admin/types'
import { MODEL_MAX_BYTES, TITLE_MAX_LENGTH } from '@maskshowroom/contracts/constants'

const MODEL_MAX_MB = MODEL_MAX_BYTES / 1024 / 1024

export const TITLE_PROBLEM_TEXT: Record<TitleProblem, string> = {
  empty: 'Enter a title.',
  too_long: `The title is too long. The limit is ${TITLE_MAX_LENGTH} characters.`,
  unprintable: 'The title has invisible characters, such as tabs. Type it by hand.',
}

export const MODEL_PROBLEM_TEXT: Record<ModelProblem, string> = {
  missing: 'Add a model file.',
  uploading: 'Wait until the model is uploaded, or cancel the upload.',
  gone: 'The server no longer has this model. Upload the file again.',
}

export const FILE_PROBLEM_TEXT: Record<FileProblem, string> = {
  not_glb: 'This is not a GLB file. Export the mask as glTF 2.0 in the GLB format, with the .glb extension.',
  empty: 'The file is empty. Export the mask again.',
  too_large: `The file is larger than ${MODEL_MAX_MB} MB. Make the textures smaller and export the mask again.`,
}

type ReasonTexts = Partial<Record<FailureReason, string>>

const UNKNOWN_TEXT = 'The server did not give a proper answer. Try again in a minute.'

const COMMON_TEXT: ReasonTexts = {
  network: 'Could not reach the server. Check the connection and try again.',
  unauthorized: 'Your session has ended. Sign in again.',
  origin_forbidden: 'The server refused the request. Open the panel at the main address of the site and try again.',
  not_found: 'This showroom no longer exists: it was deleted.',
  too_many_requests: 'Too many requests. Wait a minute and try again.',
}

const SIGN_IN_TEXT: ReasonTexts = {
  invalid_credentials: 'Wrong login or password.',
  validation_failed: 'Wrong login or password.',
  too_many_requests: 'Too many attempts. Wait 15 minutes and try again.',
}

const UPLOAD_TEXT: ReasonTexts = {
  model_not_glb: 'The file is not a GLB model. Export the mask as glTF 2.0 in the GLB format.',
  model_corrupted: 'The file is damaged. Export the mask again and upload the new file.',
  model_external_reference: 'The model refers to other files. Export it as a single GLB with the textures inside.',
  payload_too_large: FILE_PROBLEM_TEXT.too_large,
  too_many_requests: 'The server is still working on another model. Wait a minute and try again.',
  unauthorized: 'The file was not uploaded: your session had ended. Try again.',
  internal: 'The server could not process the model. Try again. If it does not help, export the mask again.',
  network: 'The connection was lost during the upload. Check it and try again.',
  bad_answer: 'The connection was cut before the server finished. Try again in a minute.',
}

/** Отказы, где сервер лучше знает, что не так: его сообщение написано для автора маски. */
const EXPLAINED_BY_SERVER: ReadonlySet<FailureReason> = new Set(['model_unsupported', 'validation_failed'])

const explain = ({ reason, message }: Failure): string | null => (EXPLAINED_BY_SERVER.has(reason) ? message : null)

/** Почему не удалось обычное действие панели. */
export const describeFailure = (failure: Failure): string =>
  COMMON_TEXT[failure.reason] ?? explain(failure) ?? UNKNOWN_TEXT

/** Почему на сайте нет новых картинок маски и что с этим сделать. */
export const describePicturesProblem = (problem: PicturesProblem): string => {
  switch (problem.kind) {
    case 'no_3d':
      return (
        'The mask is saved, but there are no new pictures of it: 3D does not work here. ' +
        'Reload the page or open it in another browser, then press “Take new pictures”.'
      )
    case 'preview':
      return 'The mask is saved, but there are no new pictures of it: the preview did not load.'
    case 'not_sent':
      return `The mask is saved, but its new pictures did not reach the site. ${describeFailure(problem.failure)}`
  }
}

/** Почему не удалось войти. */
export const describeSignInFailure = (failure: Failure): string =>
  SIGN_IN_TEXT[failure.reason] ?? describeFailure(failure)

/** Почему не принят файл модели и что с ним сделать. */
export const describeUploadFailure = (failure: Failure): string =>
  UPLOAD_TEXT[failure.reason] ?? describeFailure(failure)
