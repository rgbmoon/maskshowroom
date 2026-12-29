import type { CSSProperties, MouseEvent } from 'react'

import type { ViewStore } from '#src/stores/view'
import { PLAN_ZOOM, VIEW_PLAN, ZOOM_MAX } from '#src/stores/view-constants'
import { createPalette } from '#src/utils/palette'

import { FEW_MASKS, LONG_TITLE_LENGTH, SOME_MASKS, VOICE_TILT_MIN, VOICE_TURN_STEP } from './constants'
import type { CatalogSize, MaskLocationState } from './types'

/** Цвета вокруг маски как переменные CSS: `--wall`, `--ink`, `--text` и остальные. */
export const paletteStyle = (roomColor: string): CSSProperties =>
  Object.fromEntries(Object.entries(createPalette(roomColor)).map(([name, color]) => [`--${name}`, color]))

export const maskPath = (id: string): string => `/masks/${id}`

export const isLongTitle = (title: string): boolean => title.length > LONG_TITLE_LENGTH

/** Нажатие без клавиш-модификаторов: с ними ссылку открывают в новой вкладке. */
export const isPlainClick = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean =>
  button === 0 && !metaKey && !ctrlKey && !shiftKey && !altKey

/** Состояние записи истории приходит без типа: его мог оставить кто угодно. */
export const isFromList = (state: unknown): state is MaskLocationState =>
  typeof state === 'object' && state !== null && 'fromList' in state && state.fromList === true

export const catalogSize = (count: number): CatalogSize => {
  if (count === 0) return 'none'
  if (count === 1) return 'one'
  if (count <= FEW_MASKS) return 'few'
  return count <= SOME_MASKS ? 'some' : 'many'
}

/** С общего плана — на близкий, с любого другого — на общий. */
export const togglePlan = (view: ViewStore): void =>
  view.showPlan(view.plan === VIEW_PLAN.full ? VIEW_PLAN.close : VIEW_PLAN.full)

/** Куда повёрнута фигура, откуда на неё смотрят и какой план: по фразе на каждое. */
export const describeView = ({ turn, tilt, zoom }: Pick<ViewStore, 'turn' | 'tilt' | 'zoom'>): string[] => {
  const degrees = Math.round((turn * 180) / Math.PI / VOICE_TURN_STEP) * VOICE_TURN_STEP
  // От -180 до 180: полные обороты вслух не считаем
  const facing = degrees - 360 * Math.round(degrees / 360)
  return [
    describeFacing(facing),
    Math.abs(tilt) < VOICE_TILT_MIN ? 'Eye level' : tilt > 0 ? 'From above' : 'From below',
    describeZoom(zoom),
  ]
}

const describeFacing = (degrees: number): string => {
  if (degrees === 0) return 'Facing you'
  if (Math.abs(degrees) === 180) return 'Facing away'
  return `Turned ${Math.abs(degrees)}° ${degrees > 0 ? 'right' : 'left'}`
}

const describeZoom = (zoom: number): string => {
  if (zoom < PLAN_ZOOM.close) return 'Full figure'
  return zoom === PLAN_ZOOM.close ? 'Close up' : `Zoomed in ${Math.round((zoom / ZOOM_MAX) * 100)}%`
}
