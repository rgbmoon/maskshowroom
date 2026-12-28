import 'reflect-metadata'

import { Container } from 'inversify'
import { configure } from 'mobx'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { HttpClient } from '#src/api/http-client'
import { ShowroomsApi } from '#src/api/showrooms'
import type { StageHost } from '#src/engine/stage-host'
import { CatalogPage } from '#src/pages/catalog.tsx'
import { CatalogStore } from '#src/stores/catalog'
import { STAGE_STATUS } from '#src/stores/constants'
import { MaskStore } from '#src/stores/mask'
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

const mask = container.get<MaskStore>(TOKENS.maskStore)

/** Сцена приходит отдельными чанками: список масок её не ждёт. */
const mountStage = async (): Promise<void> => {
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

createRoot(app).render(
  <StrictMode>
    <CatalogPage catalog={container.get<CatalogStore>(TOKENS.catalogStore)} mask={mask} />
  </StrictMode>
)
void mountStage()
