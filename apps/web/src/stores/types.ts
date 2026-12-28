import type { ShowroomsApi } from '#src/api/showrooms'

import type { CATALOG_STATUS } from './constants'

export type CatalogStatus = (typeof CATALOG_STATUS)[keyof typeof CATALOG_STATUS]

/** Откуда каталог берёт список. */
export type CatalogSource = Pick<ShowroomsApi, 'list'>

// Тип выведен из api: стор контракты не импортирует
export type CatalogItems = Awaited<ReturnType<CatalogSource['list']>>['items']
