import type { Ref } from 'react'
import { Link } from 'react-router'

import type { CatalogItems } from '#src/stores/types'

import { MaskPicture } from './mask-picture.tsx'
import styles from './mask-tile.module.css'
import type { MaskLocationState } from './types'
import { isLongTitle, maskPath, paletteStyle } from './utils'

const FROM_LIST: MaskLocationState = { fromList: true }

type MaskTileProps = {
  mask: CatalogItems[number]
  onOpen: (id: string) => void
  linkRef?: Ref<HTMLAnchorElement>
}

/** Плитка списка: снимок и подпись на стене цвета маски. */
export const MaskTile = ({ mask: { id, title, previewUrl, roomColor }, onOpen, linkRef }: MaskTileProps) => (
  <li className={styles.item} style={paletteStyle(roomColor)}>
    <Link ref={linkRef} to={maskPath(id)} state={FROM_LIST} onClick={() => onOpen(id)} className={styles.tile}>
      <span className={styles.picture}>
        <MaskPicture url={previewUrl} isLazy imageClassName={styles.image} blankClassName={styles.blank} />
      </span>
      <span className={styles.title} data-long={isLongTitle(title) || undefined}>
        <span>{title}</span>
      </span>
    </Link>
  </li>
)
