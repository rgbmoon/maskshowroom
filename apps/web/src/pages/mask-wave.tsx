import { observer } from 'mobx-react-lite'
import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'

import type { MaskStore } from '#src/stores/mask'
import type { MaskWave } from '#src/stores/wave-types'
import { createPalette } from '#src/utils/palette'
import type { Palette } from '#src/utils/types'

/** Отметка плашек и подписей, которые страница красит вслед за волной. Ссылки и кнопки панелей красятся сами. */
export const TINTED = { 'data-tinted': true } as const
/** Отметка подложки под рядом: граница волны проходит прямо по ней. */
export const FADE = { 'data-fade': true } as const

const PARTS = '[data-tinted], [data-panel] :is(a, button)'
/** Имена цветов одни и те же у любой комнаты. */
const COLOR_NAMES = Object.keys(createPalette('#808080'))

type MaskWaveTintProps = { mask: MaskStore; page: RefObject<HTMLElement | null> }

/**
 * Красит страницу вслед за кругом на сцене: каждая часть меняет цвет, когда круг дошёл до её середины. Пишет прямо в DOM:
 * круг движется в каждом кадре, и страница ради него не перерисовывается.
 */
export const MaskWaveTint = observer(function MaskWaveTint({ mask, page }: MaskWaveTintProps) {
  const { wave } = mask
  useLayoutEffect(() => {
    if (page.current) tint(page.current, wave)
  }, [page, wave])
  return null
})

const tint = (page: HTMLElement, wave: MaskWave | null): void => {
  const parts = [...page.querySelectorAll<HTMLElement>(PARTS)]
  const fade = page.querySelector<HTMLElement>('[data-fade]')
  if (!wave) {
    for (const part of parts) paint(part, null)
    if (fade) setProperty(fade, 'background', null)
    setProperty(page, '--low-ink', null)
    page.removeAttribute('data-wave')
    return
  }

  // Сначала все размеры, потом все цвета: вперемешку браузер пересчитывал бы страницу на каждой части
  const reached = parts.map((part) => isReached(wave, centerOf(part)))
  const { width, height } = page.getBoundingClientRect()
  const wall = fade && splitWall(wave, fade.getBoundingClientRect())

  page.setAttribute('data-wave', '')
  const colors = createPalette(wave.to)
  parts.forEach((part, index) => paint(part, reached[index] ? colors : null))
  setProperty(page, '--low-ink', isReached(wave, { x: width / 2, y: height }) ? colors.ink : null)
  if (fade) setProperty(fade, 'background', wall)
}

const centerOf = (part: HTMLElement): { x: number; y: number } => {
  const { left, top, width, height } = part.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}

const isReached = ({ x, y, radius }: MaskWave, point: { x: number; y: number }): boolean =>
  Math.hypot(point.x - x, point.y - y) <= radius

/** Даёт части её собственные цвета, а с `null` возвращает общие: их странице задаёт `paletteStyle`. */
const paint = (part: HTMLElement, colors: Palette | null): void => {
  if (part.hasAttribute('data-reached') === (colors !== null)) return
  part.toggleAttribute('data-reached', colors !== null)
  if (colors) for (const [name, color] of Object.entries(colors)) part.style.setProperty(`--${name}`, color)
  else for (const name of COLOR_NAMES) part.style.removeProperty(`--${name}`)
}

/** Цвета двух стен по обе стороны круга. */
const splitWall = ({ x, y, radius, from, to }: MaskWave, { left, top }: DOMRect): string => {
  const [inside, outside] = [to, from].map((color) => createPalette(color).wall)
  return `radial-gradient(circle at ${x - left}px ${y - top}px, ${inside} ${radius}px, ${outside} ${radius + 1}px)`
}

const setProperty = ({ style }: HTMLElement, name: string, value: string | null): void => {
  if (value === null) style.removeProperty(name)
  else style.setProperty(name, value)
}
