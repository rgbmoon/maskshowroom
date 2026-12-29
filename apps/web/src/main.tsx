import 'reflect-metadata'

import { Container } from 'inversify'
import { configure } from 'mobx'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'

import { HttpClient } from '#src/api/http-client'
import { ShowroomsApi } from '#src/api/showrooms'
import { Notice } from '#src/components/notice.tsx'
import { Site, SiteLayout } from '#src/components/site.tsx'
import type { StageHost } from '#src/engine/stage-host'
import { CatalogPage } from '#src/pages/catalog.tsx'
import { LoadErrorPage } from '#src/pages/load-error.tsx'
import { MaskPage } from '#src/pages/mask.tsx'
import { NotFoundPage } from '#src/pages/not-found.tsx'
import { TermsPage } from '#src/pages/terms.tsx'
import type { EditorStore } from '#src/stores/admin/editor'
import type { SessionStore } from '#src/stores/admin/session'
import type { ShowroomListStore } from '#src/stores/admin/showroom-list'
import { CatalogStore } from '#src/stores/catalog'
import { STAGE_STATUS } from '#src/stores/constants'
import { MaskStore } from '#src/stores/mask'
import { SnapshotStore } from '#src/stores/snapshot'
import { TourStore } from '#src/stores/tour'
import type { StageStatus } from '#src/stores/types'
import { ViewStore } from '#src/stores/view'
import { TOKENS } from '#src/tokens'
import type { Fetch } from '#src/types'

/** Пауза перед докачкой сцены там, где простоя не дождаться. */
const PRELOAD_DELAY_MS = 1000

configure({ enforceActions: 'always' })

const app = document.getElementById('app')
const stage = document.getElementById('stage')
if (!app || !stage) throw new Error('Missing #app or #stage element')

const container = new Container({ defaultScope: 'Singleton' })
container.bind(TOKENS.window).toConstantValue(window)
container.bind(TOKENS.isTouchDevice).toConstantValue(window.matchMedia('(pointer: coarse)').matches)
container.bind(TOKENS.stageElement).toConstantValue(stage)
// Обёртка: `fetch`, вызванный как метод чужого объекта, браузер отклоняет
container.bind<Fetch>(TOKENS.fetch).toConstantValue((url, init) => window.fetch(url, init))
container.bind(TOKENS.httpClient).to(HttpClient)
container.bind(TOKENS.showroomsApi).to(ShowroomsApi)
container.bind(TOKENS.catalogStore).to(CatalogStore)
container.bind(TOKENS.maskStore).to(MaskStore)
container.bind(TOKENS.viewStore).to(ViewStore)
container.bind(TOKENS.snapshotStore).to(SnapshotStore)
container.bind(TOKENS.tourStore).to(TourStore)

const catalog = container.get<CatalogStore>(TOKENS.catalogStore)
const mask = container.get<MaskStore>(TOKENS.maskStore)
const view = container.get<ViewStore>(TOKENS.viewStore)
const tour = container.get<TourStore>(TOKENS.tourStore)
const isTouchDevice = container.get<boolean>(TOKENS.isTouchDevice)

const importStage = () => import('#src/scenes/stage-module')

/** Заранее докачивает код сцены, когда браузеру нечем заняться: первая маска откроется быстрее. Сцену не запускает. */
const preloadStage = (): void => {
  // Отказ здесь не виден: код запросит страница маски и сама о нём скажет
  const load = () => void importStage().catch(() => {})
  // В Safari requestIdleCallback нет
  if ('requestIdleCallback' in window) window.requestIdleCallback(load)
  else setTimeout(load, PRELOAD_DELAY_MS)
}

const reportStage = (status: StageStatus): void => {
  mask.setStage(status)
  container.get<SnapshotStore>(TOKENS.snapshotStore).setStage(status)
}

let isStageRequested = false

/**
 * Сцена приходит отдельными чанками: список масок её не ждёт. Просит её страница, которой она нужна. Повторный вызов
 * ничего не делает: канвас на странице один.
 */
const mountStage = async (): Promise<void> => {
  if (isStageRequested) return
  isStageRequested = true

  try {
    const { stageModule } = await importStage()
    container.load(stageModule)
    const mounted = container.get<StageHost>(TOKENS.stageHost).mount()
    reportStage(mounted ? STAGE_STATUS.ready : STAGE_STATUS.unsupported)
  } catch (error) {
    reportStage(STAGE_STATUS.failed)
    window.reportError(error)
  }
}

const requestStage = (): void => void mountStage()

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
        onPreviewNeeded={requestStage}
      />
    ),
  }
}

const router = createBrowserRouter([
  {
    errorElement: (
      <Site>
        <Notice>
          <LoadErrorPage />
        </Notice>
      </Site>
    ),
    hydrateFallbackElement: <p role="status">Loading…</p>,
    children: [
      { path: 'admin/*', lazy: loadAdmin },
      {
        element: <SiteLayout />,
        children: [
          { index: true, element: <CatalogPage catalog={catalog} onReady={preloadStage} /> },
          {
            path: 'masks/:id',
            element: (
              <MaskPage
                catalog={catalog}
                mask={mask}
                view={view}
                tour={tour}
                isTouchDevice={isTouchDevice}
                onStageNeeded={requestStage}
              />
            ),
          },
          { path: 'terms', element: <TermsPage /> },
          {
            path: '*',
            element: (
              <Notice>
                <NotFoundPage />
              </Notice>
            ),
          },
        ],
      },
    ],
  },
])

createRoot(app).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
)
