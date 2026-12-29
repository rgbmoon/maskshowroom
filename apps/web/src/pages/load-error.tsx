/** Страница, код которой не загрузился или сломался. */
export const LoadErrorPage = () => (
  <div role="alert">
    <h1>Something went wrong</h1>
    <p>Could not open the page. Reload it to try again.</p>
    <button type="button" onClick={() => window.location.reload()}>
      Reload
    </button>
  </div>
)
