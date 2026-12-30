import {
  CUTOUT_CONTENT_TYPE,
  CUTOUT_MAX_BYTES,
  CUTOUT_MAX_SIDE,
  MODEL_MAX_BYTES,
  PREVIEW_CONTENT_TYPE,
  PREVIEW_MAX_BYTES,
  PREVIEW_MAX_SIDE,
} from '@maskshowroom/contracts/constants'
import type { MaskFileKind } from '@maskshowroom/contracts/models'

import type { ImageFormat, ImageKind } from './types'

/** Токен DI: выдача временных ссылок, `ModelLinks`. */
export const MODEL_LINKS = Symbol('MODEL_LINKS')

/** Токен DI: хранилище моделей, `ModelStorage`. */
export const MODEL_FILES = Symbol('MODEL_FILES')

/** Токен DI: хранилище миниатюр и вырезок, `ModelStorage`. */
export const IMAGE_FILES = Symbol('IMAGE_FILES')

/** Токен DI: часы, `Clock`. */
export const CLOCK = Symbol('CLOCK')

/** Каталоги внутри `AppConfig.storageDir`. */
export const MODELS_DIRECTORY = 'models'
export const IMAGES_DIRECTORY = 'images'

const HOUR_MS = 60 * 60 * 1000

/** Метка ключа ссылок: из того же секрета с другой меткой получился бы другой ключ. */
export const LINK_KEY_INFO = 'maskshowroom:model-links:v1'

/** Ссылка живёт от одного до двух таких шагов: все выданные за один час одинаковы, и кэш браузера работает. */
export const LINK_STEP_MS = HOUR_MS

export const IMAGE_FORMATS: Record<ImageKind, ImageFormat> = {
  preview: {
    contentType: PREVIEW_CONTENT_TYPE,
    signature: [0xff, 0xd8, 0xff],
    maxSide: PREVIEW_MAX_SIDE,
    maxBytes: PREVIEW_MAX_BYTES,
  },
  cutout: {
    contentType: CUTOUT_CONTENT_TYPE,
    signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    maxSide: CUTOUT_MAX_SIDE,
    maxBytes: CUTOUT_MAX_BYTES,
  },
}

/** Предел готового файла с другого сайта. */
export const FILE_MAX_BYTES: Record<MaskFileKind, number> = {
  model: MODEL_MAX_BYTES,
  light: MODEL_MAX_BYTES,
  preview: PREVIEW_MAX_BYTES,
  cutout: CUTOUT_MAX_BYTES,
}

/** Снимок уже сжат браузером: второе сжатие не должно быть заметно. */
export const PREVIEW_QUALITY = 88

/** Каталог запрашивает по две картинки на маску сразу, а общий лимит — 60 в минуту. */
export const IMAGE_LIMIT = { limit: 600, ttl: 60 * 1000 }

/** Картинка по адресу с хэшем не меняется никогда. */
export const IMAGE_CACHE_CONTROL = 'public, max-age=31536000, immutable'

export const CLEANUP_INTERVAL_MS = 6 * HOUR_MS

/** Сколько живут модель без шоурума и файл без записи: загрузку успевают закончить, а шоурум — создать. */
export const UNUSED_AGE_MS = 24 * HOUR_MS

/** Сколько живёт временный файл: запись занимает секунды, старый остался от оборванной. */
export const TEMPORARY_AGE_MS = HOUR_MS
