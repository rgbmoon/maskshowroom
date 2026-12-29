import type { MaskFit } from '#src/models'

/** Длина названия шоурума после обрезки пробелов. */
export const TITLE_MAX_LENGTH = 120

/** Предел загрузки: Cloudflare на бесплатном тарифе не пропускает запросы больше 100 МБ. */
export const MODEL_MAX_BYTES = 90 * 1024 * 1024

/** Наибольшая сторона текстуры в полной версии маски: большие сервер уменьшает. */
export const MODEL_TEXTURE_MAX_SIDE = 4096

/** Столько треугольников тянет слабый телефон. Маску тяжелее сервер облегчает до этого числа. */
export const LIGHT_MAX_TRIANGLES = 60_000

/** Наибольшая сторона текстуры в лёгкой версии. */
export const LIGHT_TEXTURE_MAX_SIDE = 2048

/**
 * Узел с лёгкой копией маски, которая только бросает тень. Сервер кладёт его в модель, сайт узнаёт по имени: остальные
 * имена сервер удаляет. Только буквы и подчёркивание: другие знаки загрузчик three.js меняет.
 */
export const SHADOW_NODE_NAME = 'mask_shadow'

export const MODEL_CONTENT_TYPE = 'model/gltf-binary'

/** Миниатюра — снимок сцены. JPEG, потому что WebP из канваса умеют кодировать не все браузеры. */
export const PREVIEW_CONTENT_TYPE = 'image/jpeg'

/** Наибольшая сторона миниатюры в пикселях: крупных картинок сайт не отдаёт. */
export const PREVIEW_MAX_SIDE = 512

export const PREVIEW_MAX_BYTES = 300 * 1024

/** Вырезка — маска на прозрачном фоне для ряда масок. PNG: в JPEG прозрачности нет. */
export const CUTOUT_CONTENT_TYPE = 'image/png'

export const CUTOUT_MAX_SIDE = 256

/** С запасом вмещает любую картинку 256 × 256 с прозрачностью, даже несжатую. */
export const CUTOUT_MAX_BYTES = 300 * 1024

/** Посадка без поправок. */
export const DEFAULT_MASK_FIT: MaskFit = { scale: 1, offset: [0, 0, 0], rotation: [0, 0, 0] }
