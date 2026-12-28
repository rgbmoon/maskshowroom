import 'reflect-metadata'

import { Container } from 'inversify'
import { configure } from 'mobx'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { HttpClient } from '#src/api/http-client'
import { ShowroomsApi } from '#src/api/showrooms'
import type { Fetch } from '#src/api/types'
import { CatalogPage } from '#src/pages/catalog.tsx'
import { CatalogStore } from '#src/stores/catalog'
import { TOKENS } from '#src/tokens'

configure({ enforceActions: 'always' })

const container = new Container({ defaultScope: 'Singleton' })
// Обёртка: `fetch`, вызванный как метод чужого объекта, браузер отклоняет
container.bind<Fetch>(TOKENS.fetch).toConstantValue((url, init) => window.fetch(url, init))
container.bind(TOKENS.httpClient).to(HttpClient)
container.bind(TOKENS.showroomsApi).to(ShowroomsApi)
container.bind(TOKENS.catalogStore).to(CatalogStore)

const app = document.getElementById('app')
if (!app) throw new Error('Missing #app element')

createRoot(app).render(
  <StrictMode>
    <CatalogPage catalog={container.get<CatalogStore>(TOKENS.catalogStore)} />
  </StrictMode>
)
