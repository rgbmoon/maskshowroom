import { observer } from 'mobx-react-lite'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'

import { Eyes } from '#src/components/eyes.tsx'
import { MaskTile } from '#src/components/mask-tile.tsx'
import type { EyesState } from '#src/components/types'
import { usePageTitle } from '#src/components/use-page-title'
import { catalogSize } from '#src/components/utils'
import type { CatalogStore } from '#src/stores/catalog'
import { CATALOG_STATUS } from '#src/stores/constants'

import styles from './catalog.module.css'

type CatalogPageProps = {
  catalog: CatalogStore
  /** Список на экране: можно докачивать то, что понадобится дальше. */
  onReady: () => void
}

/** Список масок: знак, плитки и ссылка на условия использования в одной сетке. */
export const CatalogPage = observer(function CatalogPage({ catalog, onReady }: CatalogPageProps) {
  const { status, items } = catalog
  const isReady = status === CATALOG_STATUS.ready
  const isBare = !isReady || items.length === 0

  const heading = useRef<HTMLHeadingElement>(null)
  const returnTile = useRef<HTMLAnchorElement>(null)
  const [returnId] = useState(() => catalog.lastOpenedId)

  usePageTitle(null)
  useEffect(() => void catalog.open(), [catalog])
  useEffect(() => {
    if (isReady) onReady()
  }, [isReady, onReady])

  // Возврат со страницы маски. Прокрутку уже восстановил маршрутизатор: сдвигаем её, только если плитки не видно
  useEffect(() => {
    const tile = returnTile.current
    if (!isReady || !tile || catalog.lastOpenedId === null) return

    catalog.lastOpenedId = null
    tile.focus({ preventScroll: true })
    const { top, bottom } = tile.getBoundingClientRect()
    if (bottom <= 0 || top >= window.innerHeight) tile.scrollIntoView({ block: 'center' })
  }, [catalog, isReady])

  const retry = () => {
    void catalog.load()
    // Нажатая кнопка сейчас исчезнет: фокус не должен потеряться
    heading.current?.focus()
  }

  return (
    <main
      className={isBare ? styles.bare : styles.grid}
      data-size={catalogSize(items.length)}
      style={{ '--cells': items.length + 1 } as CSSProperties}
    >
      <header className={styles.intro}>
        <Eyes className={styles.sign} />
        <h1 ref={heading} tabIndex={-1} aria-label="Mask showroom" className={styles.name}>
          <span>Mask</span>
          <span>show</span>
          <span>room</span>
        </h1>
        {isBare ? (
          <CatalogState catalog={catalog} onRetry={retry} />
        ) : (
          <p className={styles.lead}>
            <span>Pick a mask. </span>
            <span>See it worn.</span>
          </p>
        )}
      </header>

      {isBare ? (
        <Wall eyes={WALL_EYES[status]} />
      ) : (
        <ul role="list" aria-label="Masks" className={styles.masks}>
          {items.map((item) => (
            <MaskTile
              key={item.id}
              mask={item}
              onOpen={(id) => {
                catalog.lastOpenedId = id
              }}
              linkRef={item.id === returnId ? returnTile : undefined}
            />
          ))}
        </ul>
      )}

      <footer className={styles.foot}>
        <Link to="/terms">Terms of use</Link>
      </footer>
    </main>
  )
})

const WALL_EYES: Record<CatalogStore['status'], EyesState> = {
  [CATALOG_STATUS.idle]: 'opening',
  [CATALOG_STATUS.loading]: 'opening',
  [CATALOG_STATUS.ready]: 'open',
  [CATALOG_STATUS.error]: 'wink',
}

/** Вместо плиток: тёмная стена, на которую смотрят две прорези. Новый ключ запускает движение век сначала. */
const Wall = ({ eyes }: { eyes: EyesState }) => (
  <div className={styles.wall}>
    <Eyes key={eyes} state={eyes} className={styles.wallEyes} />
  </div>
)

type CatalogStateProps = { catalog: CatalogStore; onRetry: () => void }

const CatalogState = observer(function CatalogState({ catalog: { status }, onRetry }: CatalogStateProps) {
  switch (status) {
    case CATALOG_STATUS.idle:
    case CATALOG_STATUS.loading:
      return (
        <div role="status" className={styles.state}>
          <p className={styles.stateTitle}>Loading masks</p>
        </div>
      )
    case CATALOG_STATUS.ready:
      return (
        <div role="status" className={styles.state}>
          <p className={styles.stateTitle}>Nothing on the wall yet</p>
          <p>New masks will show up here.</p>
        </div>
      )
    case CATALOG_STATUS.error:
      return (
        <div role="alert" className={styles.state}>
          <p className={styles.stateTitle}>The masks didn’t load</p>
          <p>Check your connection and try again.</p>
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      )
  }
})
