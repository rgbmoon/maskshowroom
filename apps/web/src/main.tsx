import 'reflect-metadata'

import { Container } from 'inversify'
import { configure } from 'mobx'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'

import { HttpClient } from '#src/api/http-client'
import { ShowroomsApi } from '#src/api/showrooms'
import type { StageHost } from '#src/engine/stage-host'
import { CatalogPage } from '#src/pages/catalog.tsx'
import { LoadErrorPage } from '#src/pages/load-error.tsx'
import { NotFoundPage } from '#src/pages/not-found.tsx'
import type { EditorStore } from '#src/stores/admin/editor'
import type { SessionStore } from '#src/stores/admin/session'
import type { ShowroomListStore } from '#src/stores/admin/showroom-list'
import { CatalogStore } from '#src/stores/catalog'
import { STAGE_STATUS } from '#src/stores/constants'
import { MaskStore } from '#src/stores/mask'
import { ViewStore } from '#src/stores/view'
import { TOKENS } from '#src/tokens'
import type { Fetch } from '#src/types'

configure({ enforceActions: 'always' })

const app = document.getElementById('app')
const stage = document.getElementById('stage')
if (!app || !stage) throw new Error('Missing #app or #stage element')

const container = new Container({ defaultScope: 'Singleton' })
container.bind(TOKENS.window).toConstantValue(window)
container.bind(TOKENS.stageElement).toConstantValue(stage)
// Обёртка: `fetch`, вызванный как метод чужого объекта, браузер отклоняет
container.bind<Fetch>(TOKENS.fetch).toConstantValue((url, init) => window.fetch(url, init))
container.bind(TOKENS.httpClient).to(HttpClient)
container.bind(TOKENS.showroomsApi).to(ShowroomsApi)
container.bind(TOKENS.catalogStore).to(CatalogStore)
container.bind(TOKENS.maskStore).to(MaskStore)
container.bind(TOKENS.viewStore).to(ViewStore)

const mask = container.get<MaskStore>(TOKENS.maskStore)

let isStageRequested = false

/** Сцена приходит отдельными чанками: список масок её не ждёт. Повторный вызов ничего не делает: канвас на странице один. */
const mountStage = async (): Promise<void> => {
  if (isStageRequested) return
  isStageRequested = true

  try {
    const { stageModule } = await import('#src/scenes/stage-module')
    container.load(stageModule)
    const mounted = container.get<StageHost>(TOKENS.stageHost).mount()
    mask.setStage(mounted ? STAGE_STATUS.ready : STAGE_STATUS.unsupported)
  } catch (error) {
    mask.setStage(STAGE_STATUS.failed)
    window.reportError(error)
  }
}

/** Админ-панель вместе со сторами и стилями приходит, только когда её открыли. */
const loadAdmin = async () => {
  const { AdminApp, adminModule } = await import('#src/pages/admin/admin-app.tsx')
  container.load(adminModule)
  return {
    element: (
      <AdminApp
        session={container.get<SessionStore>(TOKENS.sessionStore)}
        list={container.get<ShowroomListStore>(TOKENS.showroomListStore)}
        editor={container.get<EditorStore>(TOKENS.editorStore)}
        mask={mask}
        onPreviewNeeded={() => void mountStage()}
      />
    ),
  }
}

const router = createBrowserRouter([
  {
    errorElement: <LoadErrorPage />,
    hydrateFallbackElement: <p role="status">Loading…</p>,
    children: [
      {
        index: true,
        element: <CatalogPage catalog={container.get<CatalogStore>(TOKENS.catalogStore)} mask={mask} />,
      },
      { path: 'admin/*', lazy: loadAdmin },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

createRoot(app).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
)
// Админ-панель просит сцену сама, когда открыта форма
if (window.location.pathname === '/') void mountStage()
