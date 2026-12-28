/** Длина названия шоурума после обрезки пробелов. */
export const TITLE_MAX_LENGTH = 120

/** Предел загрузки: Cloudflare на бесплатном тарифе не пропускает запросы больше 100 МБ. */
export const MODEL_MAX_BYTES = 90 * 1024 * 1024

export const MODEL_CONTENT_TYPE = 'model/gltf-binary'

/** Миниатюра — снимок сцены. JPEG, потому что WebP из канваса умеют кодировать не все браузеры. */
export const PREVIEW_CONTENT_TYPE = 'image/jpeg'

/** Наибольшая сторона миниатюры в пикселях: крупных картинок сайт не отдаёт. */
export const PREVIEW_MAX_SIDE = 512

export const PREVIEW_MAX_BYTES = 300 * 1024
