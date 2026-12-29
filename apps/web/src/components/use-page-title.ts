import { useEffect } from 'react'

/** Название вкладки: страница и сайт, без страницы — только сайт. `isCurrent` — страница сейчас главная на экране. */
export const usePageTitle = (page: string | null, isCurrent = true): void => {
  useEffect(() => {
    if (!isCurrent) return
    document.title = page === null ? 'Mask showroom' : `${page} · Mask showroom`
  }, [page, isCurrent])
}
