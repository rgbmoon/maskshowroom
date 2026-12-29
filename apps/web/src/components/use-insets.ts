import { useEffect } from 'react'
import type { RefObject } from 'react'

import type { ViewStore } from '#src/stores/view'
import { NO_INSETS } from '#src/stores/view-constants'
import type { Insets } from '#src/stores/view-constants'

import { FEET_AIR } from './constants'

/** Отметка элементов, которые занимают край экрана: ряд масок и кнопки. */
export const PANEL = { 'data-panel': true } as const

/** Сообщает сцене, что заняли панели страницы: маска встаёт в середину свободного места. */
export const useInsets = (page: RefObject<HTMLElement | null>, view: ViewStore, hasPanels: unknown): void => {
  useEffect(() => {
    const root = page.current
    if (!root) return

    const panels = [...root.querySelectorAll<HTMLElement>('[data-panel]')]
    // Поворот экрана и смена размеров меняют или страницу, или сами панели
    const observer = new ResizeObserver(() => view.setInsets(measureInsets(root, panels)))
    for (const element of [root, ...panels]) observer.observe(element)
    return () => observer.disconnect()
  }, [page, view, hasPanels])

  useEffect(() => () => view.setInsets(NO_INSETS), [view])
}

/** Размеры берём без учёта `translate`: панели ещё могут выезжать. */
const measureInsets = ({ clientWidth, clientHeight }: HTMLElement, panels: HTMLElement[]): Insets => {
  const insets = { ...NO_INSETS }
  for (const { offsetLeft, offsetTop, offsetWidth, offsetHeight } of panels) {
    // Полоса снизу шире, чем выше; у телефона боком ряд и кнопки стоят столбиками по сторонам
    const isColumn = offsetHeight > offsetWidth
    if (!isColumn) insets.bottom = Math.max(insets.bottom, clientHeight - offsetTop)
    else if (offsetLeft < clientWidth / 2) insets.left = Math.max(insets.left, offsetLeft + offsetWidth)
    else insets.right = Math.max(insets.right, clientWidth - offsetLeft)
  }
  return { ...insets, bottom: insets.bottom + FEET_AIR }
}
