import { observer } from 'mobx-react-lite'
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useLocation } from 'react-router'

import { Eyes } from '#src/components/eyes.tsx'
import { MaskTile, placeOf } from '#src/components/mask-tile.tsx'
import { PassageContext } from '#src/components/passage'
import type { Departure, TilePlace } from '#src/components/passage'
import { Still } from '#src/components/still.tsx'
import type { EyesState } from '#src/components/types'
import { useReducedMotion } from '#src/components/use-media-query'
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
  const tiles = useRef<HTMLUListElement>(null)
  const isReduced = useReducedMotion()
  const { open, finishOpening, takeDeparture } = useContext(PassageContext)
  // Пока комната раскрывается, список остаётся под ней, хотя адрес уже другой
  const isCurrent = useLocation().pathname === '/'
  const [closing, setClosing] = useState<(Departure & { place: TilePlace | null }) | null>(null)

  usePageTitle(null, isCurrent)
  useEffect(() => void catalog.open(), [catalog])
  useEffect(() => {
    if (isReady) onReady()
  }, [isReady, onReady])

  // Со страницы маски вернулись: до первого кадра закрываем список её стеной, чтобы он не мелькнул
  useLayoutEffect(() => {
    if (!isCurrent) return
    finishOpening()
    const departure = takeDeparture()
    if (departure && !isReduced && isReady) setClosing({ ...departure, place: null })
  }, [isCurrent, isReady, isReduced, finishOpening, takeDeparture])

  // Прокрутку к этому времени уже восстановил маршрутизатор: сдвигаем её, только если плитки не видно
  useEffect(() => {
    const id = catalog.lastOpenedId
    if (!isCurrent || !isReady) return

    catalog.lastOpenedId = null
    const index = catalog.items.findIndex((item) => item.id === id)
    const tile = tiles.current?.children[index]?.querySelector('a')
    if (!tile) {
      setClosing(null)
      return
    }
    tile.focus({ preventScroll: true })
    const { top, bottom } = tile.getBoundingClientRect()
    if (bottom <= 0 || top >= window.innerHeight) tile.scrollIntoView({ block: 'center' })
    const place = placeOf(tile)
    setClosing((last) => last && { ...last, place })
  }, [catalog, isCurrent, isReady])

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
        <ul ref={tiles} role="list" aria-label="Masks" className={styles.masks}>
          {items.map((item) => (
            <MaskTile
              key={item.id}
              mask={item}
              onOpen={(id, place) => {
                catalog.lastOpenedId = id
                setClosing(null)
                if (!isReduced) open(place)
              }}
            />
          ))}
        </ul>
      )}

      <footer className={styles.foot}>
        <Link to="/terms">Terms of use</Link>
      </footer>

      {/* Комната, которая не успела раскрыться, ждёт места плитки: закрывать весь экран ей нечем */}
      {closing && (closing.place || closing.radius === null) && (
        <div className={styles.closing}>
          <Still
            mask={closing.mask}
            motion={closing.place ? 'closing' : undefined}
            place={closing.place}
            radius={closing.radius}
            onMotionEnd={() => setClosing(null)}
          />
        </div>
      )}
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
