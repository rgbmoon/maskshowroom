import { createContext } from 'react'

import type { CatalogItems } from '#src/stores/types'

/** Точка и снимок плитки на экране, CSS-пиксели. */
export type TilePlace = {
  x: number
  y: number
  picture: { left: number; top: number; width: number; height: number }
}

/** Маска, со страницы которой ушли, и радиус круга, если комната ещё не раскрылась. */
export type Departure = { mask: CatalogItems[number]; radius: number | null }

/**
 * Переход между списком и маской. Страница, на которую пришли, работает сразу: круг — только рисунок поверх, и ждать его
 * никто не должен.
 */
export type Passage = {
  /** Откуда раскрывается комната; `null` — ничего не раскрывается. */
  opening: TilePlace | null
  open: (from: TilePlace) => void
  /** Круг закрыл весь экран или больше не нужен. */
  finishOpening: () => void
  /** Страница маски сообщает, что на ней сейчас видно: уйти с неё могут и кнопкой браузера. */
  setDeparture: (departure: Departure | null) => void
  /** Отдаёт последнее из `setDeparture` один раз. */
  takeDeparture: () => Departure | null
}

const STILL: Passage = {
  opening: null,
  open: () => {},
  finishOpening: () => {},
  setDeparture: () => {},
  takeDeparture: () => null,
}

export const PassageContext = createContext<Passage>(STILL)
