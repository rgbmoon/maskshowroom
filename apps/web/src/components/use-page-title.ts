import { useEffect } from 'react'

/** Название вкладки: страница и сайт, без страницы — только сайт. */
export const usePageTitle = (page: string | null): void => {
  useEffect(() => {
    document.title = page === null ? 'Mask showroom' : `${page} · Mask showroom`
  }, [page])
}
