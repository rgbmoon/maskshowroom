import type { ReactNode } from 'react'
import { Outlet, ScrollRestoration } from 'react-router'

import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'

import { paletteStyle } from './utils'

const NEUTRAL_STYLE = paletteStyle(NEUTRAL_ROOM_COLOR)

/** Корень страниц сайта: сброс стилей и нейтральные цвета. Админ-панель живёт без него. */
export const Site = ({ children }: { children: ReactNode }) => (
  <div data-site style={NEUTRAL_STYLE}>
    {children}
  </div>
)

/** Общая обёртка маршрутов сайта. Место прокрутки помним по адресу: к списку возвращаются и новой записью в истории. */
export const SiteLayout = () => (
  <Site>
    <Outlet />
    <ScrollRestoration getKey={({ pathname }) => pathname} />
  </Site>
)
