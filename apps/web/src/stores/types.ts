import type { ShowroomsApi } from '#src/api/showrooms'

import type { CATALOG_STATUS, MASK_STATUS, STAGE_STATUS } from './constants'

export type CatalogStatus = (typeof CATALOG_STATUS)[keyof typeof CATALOG_STATUS]

/** Откуда каталог берёт список. */
export type CatalogSource = Pick<ShowroomsApi, 'list'>

// Тип выведен из api: стор контракты не импортирует
export type CatalogItems = Awaited<ReturnType<CatalogSource['list']>>['items']

export type MaskStatus = (typeof MASK_STATUS)[keyof typeof MASK_STATUS]
export type StageStatus = (typeof STAGE_STATUS)[keyof typeof STAGE_STATUS]

/** Откуда берутся данные маски со ссылкой на модель. */
export type MaskSource = Pick<ShowroomsApi, 'get'>
export type MaskShowroom = Awaited<ReturnType<MaskSource['get']>>

/** Чего сцене хватает, чтобы показать маску. У модели из админ-панели публичной записи ещё может не быть. */
export type MaskContent = Pick<MaskShowroom, 'model' | 'fit' | 'roomColor'>
export type MaskFit = MaskShowroom['fit']
