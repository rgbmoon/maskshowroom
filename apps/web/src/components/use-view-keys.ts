import { useEffect, useEffectEvent } from 'react'

import type { TourStore } from '#src/stores/tour'
import type { ViewStore } from '#src/stores/view'
import { PLAN_ZOOM } from '#src/stores/view-constants'

import { KEY_TILT, KEY_TURN, KEY_TURN_FAST } from './constants'
import { togglePlan } from './utils'

type ViewKeys = {
  view: ViewStore
  tour: TourStore
  /** Маска на сцене: есть что крутить. */
  isShown: boolean
  isHelpOpen: boolean
  onHelp: () => void
  /** Следующая маска или прошлая. */
  onStep: (step: 1 | -1) => void
  onLeave: () => void
}

/**
 * Клавиши страницы маски. Знаки узнаём по символу, буквы — по месту на клавиатуре: в другой раскладке они те же. Сочетания
 * с Ctrl, Alt и Cmd принадлежат браузеру.
 */
export const useViewKeys = (options: ViewKeys): void => {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const { isHelpOpen, tour } = options
    const { altKey, ctrlKey, metaKey, defaultPrevented, isComposing } = event
    if (isHelpOpen || altKey || ctrlKey || metaKey || defaultPrevented || isComposing) return

    const act = actionOf(event, options)
    if (!act) return
    event.preventDefault()
    tour.takeOver()
    act()
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

const actionOf = (event: KeyboardEvent, options: ViewKeys): (() => void) | null => {
  const { key, code, shiftKey, repeat } = event
  const { view, tour, isShown, onHelp, onStep, onLeave } = options

  if (key === 'Escape') {
    if (repeat) return () => {}
    if (tour.isOn) return () => tour.skip()
    return view.zoom > PLAN_ZOOM.close ? () => view.zoomTo(PLAN_ZOOM.close) : onLeave
  }

  if (key.startsWith('Arrow')) {
    if (!isShown) return null
    const turn = shiftKey ? KEY_TURN_FAST : KEY_TURN
    switch (key) {
      case 'ArrowLeft':
        return () => view.turnBy(-turn)
      case 'ArrowRight':
        return () => view.turnBy(turn)
      case 'ArrowUp':
        return () => view.tiltBy(-KEY_TILT)
      default:
        return () => view.tiltBy(KEY_TILT)
    }
  }

  // Одиночные клавиши можно отключить: голосовой ввод и дрожь рук нажимают их случайно
  if (!tour.singleKeys && !document.activeElement?.matches('[data-scene]')) return null

  if (isShown) {
    if (key === '+' || key === '=') return () => view.zoomIn()
    if (key === '-' || key === '_') return () => view.zoomOut()
    if (key === '0') return () => view.reset()
  }
  // Удержание листало бы маски и мигало планами
  if (repeat) return null
  if (key === '?') return onHelp
  switch (code) {
    case 'KeyH':
      return onHelp
    case 'KeyN':
      return () => onStep(1)
    case 'KeyP':
      return () => onStep(-1)
    case 'KeyF':
      return isShown ? () => togglePlan(view) : null
    default:
      return null
  }
}
