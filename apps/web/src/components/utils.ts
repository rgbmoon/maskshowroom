import type { CSSProperties, MouseEvent } from 'react'

import { createPalette } from '#src/utils/palette'

import { FEW_MASKS, LONG_TITLE_LENGTH, SOME_MASKS } from './constants'
import type { CatalogSize, MaskLocationState } from './types'

/** Цвета вокруг маски как переменные CSS: `--wall`, `--ink`, `--text` и остальные. */
export const paletteStyle = (roomColor: string): CSSProperties =>
  Object.fromEntries(Object.entries(createPalette(roomColor)).map(([name, color]) => [`--${name}`, color]))

export const maskPath = (id: string): string => `/masks/${id}`

export const isLongTitle = (title: string): boolean => title.length > LONG_TITLE_LENGTH

/** Нажатие без клавиш-модификаторов: с ними ссылку открывают в новой вкладке. */
export const isPlainClick = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean =>
  button === 0 && !metaKey && !ctrlKey && !shiftKey && !altKey

/** Состояние записи истории приходит без типа: его мог оставить кто угодно. */
export const isFromList = (state: unknown): state is MaskLocationState =>
  typeof state === 'object' && state !== null && 'fromList' in state && state.fromList === true

export const catalogSize = (count: number): CatalogSize => {
  if (count === 0) return 'none'
  if (count === 1) return 'one'
  if (count <= FEW_MASKS) return 'few'
  return count <= SOME_MASKS ? 'some' : 'many'
}
