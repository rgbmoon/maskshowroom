/** Что страница маски знает о том, откуда пришли. Лежит в записи истории и переживает перезагрузку. */
export type MaskLocationState = { readonly fromList: true }

/**
 * Прорези-глаза: `open` — открыты, `opening` — медленно открываются, `wink` — правый закрыт.
 */
export type EyesState = 'open' | 'opening' | 'wink'

/** От числа масок зависит, сколько колонок в списке. */
export type CatalogSize = 'none' | 'one' | 'few' | 'some' | 'many'
