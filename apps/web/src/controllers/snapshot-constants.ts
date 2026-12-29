import type { SnapshotFormat } from '#src/engine/types'

/** Миниатюра для списка масок. */
export const PREVIEW_FORMAT: SnapshotFormat = { side: 512, contentType: 'image/jpeg', isTransparent: false }
/** Вырезка для ряда масок. */
export const CUTOUT_FORMAT: SnapshotFormat = { side: 256, contentType: 'image/png', isTransparent: true }

/** Кадр миниатюры, метры: высота у лица и середина относительно точки лица. Видны голова, плечи и тень на стене. */
export const PREVIEW_FRAME = { height: 0.56, centerY: -0.031 } as const

/** Во сколько раз кадр вырезки больше самой маски. */
export const CUTOUT_AIR = 1.22

/** Лампа снимка: между широким и портретным кадром сайта, чтобы тень с глазами осталась в квадрате. */
export const SNAPSHOT_LAMP = { position: [-1.75, -1.016, 4.5], target: [0.05, -0.036, -0.3] } as const
