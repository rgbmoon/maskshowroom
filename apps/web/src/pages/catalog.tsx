import { observer } from 'mobx-react-lite'
import { useEffect } from 'react'

import type { CatalogStore } from '#src/stores/catalog'
import { CATALOG_STATUS, MASK_STATUS, STAGE_STATUS } from '#src/stores/constants'
import type { MaskStore } from '#src/stores/mask'

type CatalogPageProps = { catalog: CatalogStore; mask: MaskStore }

/** Временная страница каталога: названия масок и состояние выбранной. */
export const CatalogPage = observer(function CatalogPage({ catalog, mask }: CatalogPageProps) {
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
            {items.map(({ id, title }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={id === mask.selectedId}
                  disabled={!mask.canShow}
                  onClick={() => void mask.select(id)}
                >
                  {title}
                </button>
              </li>
            ))}
          </ul>
        ))}

      <MaskState mask={mask} />
    </>
  )
})

const MaskState = observer(function MaskState({ mask }: { mask: MaskStore }) {
  if (mask.stage === STAGE_STATUS.unsupported) {
    return <p role="alert">3D is not available: this browser does not support WebGL 2 or has it turned off.</p>
  }
  if (mask.stage === STAGE_STATUS.failed) {
    return <p role="alert">Could not start the 3D view. Reload the page to try again.</p>
  }

  switch (mask.status) {
    case MASK_STATUS.idle:
      return null
    case MASK_STATUS.loading:
      return (
        <>
          <p role="status">Loading the mask…</p>
          <progress aria-label="Mask loading" value={mask.progress} />
        </>
      )
    case MASK_STATUS.ready:
      return <p role="status">The mask is ready.</p>
    case MASK_STATUS.error:
      return (
        <div role="alert">
          <p>Could not load the mask.</p>
          <button type="button" onClick={() => void mask.retry()}>
            Try again
          </button>
        </div>
      )
  }
})
