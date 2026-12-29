import type { MouseEvent } from 'react'
import { Link } from 'react-router'

import type { CatalogItems } from '#src/stores/types'

import { MaskPicture } from './mask-picture.tsx'
import styles from './mask-tile.module.css'
import type { TilePlace } from './passage'
import type { MaskLocationState } from './types'
import { isLongTitle, isPlainClick, maskPath, paletteStyle } from './utils'

const FROM_LIST: MaskLocationState = { fromList: true }

type MaskTileProps = {
  mask: CatalogItems[number]
  /** Маску открывают на этой же вкладке. */
  onOpen: (id: string, place: TilePlace) => void
}

/** Плитка списка: снимок и подпись на стене цвета маски. */
export const MaskTile = ({ mask: { id, title, previewUrl, roomColor }, onOpen }: MaskTileProps) => (
  <li className={styles.item} style={paletteStyle(roomColor)}>
    <Link
      to={maskPath(id)}
      state={FROM_LIST}
      onClick={(event) => {
        if (isPlainClick(event)) onOpen(id, placeOf(event.currentTarget, event))
      }}
      className={styles.tile}
    >
      <span data-picture className={styles.picture}>
        <MaskPicture url={previewUrl} isLazy imageClassName={styles.image} blankClassName={styles.blank} />
      </span>
      <span className={styles.title} data-long={isLongTitle(title) || undefined}>
        <span>{title}</span>
      </span>
    </Link>
  </li>
)

/** Место плитки на экране. Точка — где нажали; с клавиатуры и при возвращении — середина. */
export const placeOf = (tile: HTMLElement, click?: MouseEvent): TilePlace => {
  const { left, top, width, height } = tile.getBoundingClientRect()
  const picture = (tile.querySelector('[data-picture]') ?? tile).getBoundingClientRect()
  const isPointed = click !== undefined && click.detail > 0
  return {
    x: isPointed ? click.clientX : left + width / 2,
    y: isPointed ? click.clientY : top + height / 2,
    picture: { left: picture.left, top: picture.top, width: picture.width, height: picture.height },
  }
}
