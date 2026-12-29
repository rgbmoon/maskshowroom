import { useLayoutEffect, useRef } from 'react'
import type { AnimationEvent, CSSProperties } from 'react'

import type { CatalogItems } from '#src/stores/types'

import { MaskPicture } from './mask-picture.tsx'
import type { TilePlace } from './passage'
import styles from './still.module.css'
import { paletteStyle } from './utils'

/**
 * Движение снимка: `opening` — раскрывается кругом, `covering` — проявляется поверх сцены, `closing` — сжимается в
 * плитку, `leaving` — растворяется в сцене.
 */
export type StillMotion = 'opening' | 'covering' | 'closing' | 'leaving'

type StillProps = {
  mask: CatalogItems[number] | undefined
  motion?: StillMotion
  /** Плитка, из которой раскрывается круг или в которую сжимается. */
  place?: TilePlace | null
  /** Начальный радиус сжатия, если круг не успел раскрыться. */
  radius?: number | null
  onMotionEnd?: (motion: StillMotion) => void
}

/** Стена цвета маски и её снимок, пока сцене нечего показать. Закрывает канвас: комната на нём ещё нейтральная. */
export const Still = ({ mask, motion, place = null, radius = null, onMotionEnd }: StillProps) => {
  const still = useRef<HTMLDivElement>(null)

  // Где снимок в плитке, считаем от его места на стене: оно задано стилями
  useLayoutEffect(() => {
    const picture = still.current?.firstElementChild
    if (place && picture instanceof HTMLElement) picture.style.setProperty('--in-tile', transformTo(place, picture))
  }, [place])

  const onAnimationEnd = ({ target, currentTarget }: AnimationEvent) => {
    // Снимок внутри движется столько же, но итог подводит сама стена
    if (target === currentTarget && motion) onMotionEnd?.(motion)
  }

  return (
    <div
      ref={still}
      aria-hidden="true"
      className={styles.still}
      data-still
      data-empty={mask === undefined || undefined}
      data-motion={motion}
      style={{ ...(mask && paletteStyle(mask.roomColor)), ...(place && circleStyle(place, radius)) }}
      onAnimationEnd={onAnimationEnd}
    >
      {mask && (
        <MaskPicture key={mask.id} url={mask.previewUrl} imageClassName={styles.photo} blankClassName={styles.blank} />
      )}
    </div>
  )
}

const circleStyle = ({ x, y }: TilePlace, radius: number | null): CSSProperties => {
  const farthest = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  return { '--x': `${x}px`, '--y': `${y}px`, '--radius': `${radius ?? farthest}px` } as CSSProperties
}

/** Снимок квадратный и заполняет плитку по большей стороне; сдвиг тот же, что у `object-position` плитки. */
const transformTo = (
  { picture: { left, top, width, height } }: TilePlace,
  { offsetLeft, offsetTop, offsetWidth }: HTMLElement
): string => {
  const side = Math.max(width, height)
  const x = left - (side - width) * 0.83 - offsetLeft
  const y = top - (side - height) / 2 - offsetTop
  return `translate(${x}px, ${y}px) scale(${side / offsetWidth})`
}

/** Радиус круга, который раскрывается на этой странице прямо сейчас; `null` — такого нет. */
export const openRadius = (page: HTMLElement | null): number | null => {
  const still = page?.querySelector('[data-motion=opening]')
  const radius = still && /^circle\(([\d.]+)px/.exec(getComputedStyle(still).clipPath)
  return radius ? Number(radius[1]) : null
}
