import { observer } from 'mobx-react-lite'
import { useEffect } from 'react'

import type { CatalogStore } from '#src/stores/catalog'
import { CATALOG_STATUS } from '#src/stores/constants'

/** Временная страница каталога: список названий масок. */
export const CatalogPage = observer(function CatalogPage({ catalog }: { catalog: CatalogStore }) {
  const { status, items } = catalog

  useEffect(() => {
    void catalog.load()
  }, [catalog])

  return (
    <>
      <h1>Mask showroom</h1>

      {(status === CATALOG_STATUS.idle || status === CATALOG_STATUS.loading) && <p role="status">Loading masks…</p>}

      {status === CATALOG_STATUS.error && (
        <div role="alert">
          <p>Could not load the masks.</p>
          <button type="button" onClick={() => void catalog.load()}>
            Try again
          </button>
        </div>
      )}

      {status === CATALOG_STATUS.ready &&
        (items.length === 0 ? (
          <p>No masks yet.</p>
        ) : (
          <ul aria-label="Masks">
            {items.map((item) => (
              <li key={item.id}>{item.title}</li>
            ))}
          </ul>
        ))}
    </>
  )
})
