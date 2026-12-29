import { useEffect } from 'react'

/** Страница для неизвестного адреса. */
export const NotFoundPage = () => {
  useEffect(() => {
    document.title = 'Page not found'
  }, [])

  return (
    <>
      <h1>Page not found</h1>
      <p>There is nothing at this address.</p>
      {/* Обычный переход: у сайта и админ-панели разные стили */}
      <a href="/">Go to the masks</a>
    </>
  )
}
