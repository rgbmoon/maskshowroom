import { useCallback, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ScrollRestoration, useLocation, useOutlet } from 'react-router'

import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'

import { PassageContext } from './passage'
import type { Departure, Passage, TilePlace } from './passage'
import styles from './site.module.css'
import { paletteStyle } from './utils'

const NEUTRAL_STYLE = paletteStyle(NEUTRAL_ROOM_COLOR)

/** Корень страниц сайта: сброс стилей и нейтральные цвета. Админ-панель живёт без него. */
export const Site = ({ children }: { children: ReactNode }) => (
  <div data-site style={NEUTRAL_STYLE}>
    {children}
  </div>
)

/** Список, который остаётся на экране под раскрывающейся комнатой: тот же самый, а не копия, поэтому он не мигает. */
type HeldList = { from: TilePlace; list: ReactNode; scroll: number; width: number }

/** Общая обёртка маршрутов сайта. Место прокрутки помним по адресу: к списку возвращаются и новой записью в истории. */
export const SiteLayout = () => {
  const outlet = useOutlet()
  const isList = useLocation().pathname === '/'
  const [held, setHeld] = useState<HeldList | null>(null)
  const departure = useRef<Departure | null>(null)

  // Эти трое не меняются: на них подписаны эффекты страниц
  const finishOpening = useCallback(() => setHeld(null), [])
  const setDeparture = useCallback((next: Departure | null) => {
    departure.current = next
  }, [])
  const takeDeparture = useCallback(() => {
    const last = departure.current
    departure.current = null
    return last
  }, [])

  const passage = useMemo<Passage>(
    () => ({
      opening: isList ? null : (held?.from ?? null),
      open: (from) =>
        setHeld({ from, list: outlet, scroll: window.scrollY, width: document.documentElement.clientWidth }),
      finishOpening,
      setDeparture,
      takeDeparture,
    }),
    [held, isList, outlet, finishOpening, setDeparture, takeDeparture]
  )

  const isHeld = held !== null && !isList
  return (
    <Site>
      <PassageContext value={passage}>
        {(isList || isHeld) && (
          <div key="list" className={isHeld ? styles.held : undefined} inert={isHeld} aria-hidden={isHeld || undefined}>
            <div style={isHeld ? { width: held.width, marginTop: -held.scroll } : undefined}>
              {isHeld ? held.list : outlet}
            </div>
          </div>
        )}
        {!isList && <div key="page">{outlet}</div>}
      </PassageContext>
      <ScrollRestoration getKey={({ pathname }) => pathname} />
    </Site>
  )
}
