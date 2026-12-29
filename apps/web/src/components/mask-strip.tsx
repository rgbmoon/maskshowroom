import { observer } from 'mobx-react-lite'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { Link } from 'react-router'

import { MASK_STATUS } from '#src/stores/constants'
import type { MaskStore } from '#src/stores/mask'
import type { CatalogItems } from '#src/stores/types'

import { MaskPicture } from './mask-picture.tsx'
import styles from './mask-strip.module.css'
import { maskPath } from './utils'

type MaskStripProps = {
  items: CatalogItems
  currentId: string
  mask: MaskStore
  /** Состояние записи истории: смена маски заменяет запись, а путь назад должен остаться прежним. */
  linkState: unknown
}

/** Ряд масок. На телефоне боком это столбик, поэтому обе оси считаем одинаково. */
export const MaskStrip = observer(function MaskStrip({ items, currentId, mask, linkState }: MaskStripProps) {
  const strip = useRef<HTMLElement>(null)
  const list = useRef<HTMLUListElement>(null)
  // Весь ряд — одна остановка Tab: на выбранной маске или на той, куда фокус увели стрелками
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const tabStopId = focusedId ?? currentId
  const currentIndex = items.findIndex(({ id }) => id === currentId)

  const isPlaced = useRef(false)
  useLayoutEffect(() => {
    if (!strip.current || !list.current) return
    // Первый раз ряд сразу стоит на месте, дальше подъезжает
    centerItem(strip.current, list.current, currentIndex, isPlaced.current)
    isPlaced.current = true
  }, [currentIndex])

  useEffect(() => {
    const [frame, row] = [strip.current, list.current]
    if (!frame || !row) return

    const update = () => markEdges(frame)
    // Поворот экрана меняет размер ряда и его направление. Размер ряда меняет и смена числа масок
    const observer = new ResizeObserver(() => {
      const index = [...row.children].findIndex((item) => item.querySelector('[aria-current]'))
      centerItem(frame, row, index, false)
      update()
    })
    observer.observe(frame)
    frame.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      frame.removeEventListener('scroll', update)
    }
  }, [])

  const onKeyDown = (event: KeyboardEvent) => {
    const { altKey, ctrlKey, metaKey } = event
    if (altKey || ctrlKey || metaKey) return
    const index = nextIndex(
      event.key,
      items.findIndex(({ id }) => id === tabStopId),
      items.length
    )
    if (index === null) return

    event.preventDefault()
    // Стрелки в ряду — для ряда: сцене под ним они не нужны
    event.stopPropagation()
    list.current?.children[index]?.querySelector('a')?.focus()
  }

  return (
    <nav ref={strip} aria-label="Masks" className={styles.strip}>
      <ul
        ref={list}
        role="list"
        onKeyDown={onKeyDown}
        onBlur={({ currentTarget, relatedTarget }) => {
          if (!currentTarget.contains(relatedTarget)) setFocusedId(null)
        }}
      >
        {items.map((item) => (
          <li key={item.id}>
            <StripLink
              item={item}
              mask={mask}
              isCurrent={item.id === currentId}
              isTabStop={item.id === tabStopId}
              linkState={linkState}
              onFocus={() => setFocusedId(item.id)}
            />
          </li>
        ))}
      </ul>
    </nav>
  )
})

type StripLinkProps = {
  item: CatalogItems[number]
  mask: MaskStore
  isCurrent: boolean
  isTabStop: boolean
  linkState: unknown
  onFocus: () => void
}

const StripLink = observer(function StripLink(props: StripLinkProps) {
  const { item, mask, isCurrent, isTabStop, linkState, onFocus } = props
  // Проценты читает только выбранная: остальные из-за них не перерисовываются
  const progress = isCurrent && mask.status === MASK_STATUS.loading ? mask.progress : null

  return (
    <Link
      to={maskPath(item.id)}
      replace
      state={linkState}
      tabIndex={isTabStop ? 0 : -1}
      aria-current={isCurrent || undefined}
      draggable={false}
      onFocus={onFocus}
      className={styles.link}
      data-loading={progress === null ? undefined : true}
      style={progress === null ? undefined : ({ '--progress': progress } as CSSProperties)}
    >
      <MaskPicture url={item.cutoutUrl} isLazy imageClassName={styles.image} blankClassName={styles.blank} />
      <span className={styles.name} title={item.title}>
        {item.title}
      </span>
      <span className={styles.line} />
    </Link>
  )
})

const nextIndex = (key: string, index: number, count: number): number | null => {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return Math.min(index + 1, count - 1)
    case 'ArrowLeft':
    case 'ArrowUp':
      return Math.max(index - 1, 0)
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}

/** Ставит маску по центру. `scrollIntoView` не подходит: он двигает и страницу. */
const centerItem = (strip: HTMLElement, list: HTMLElement, index: number, isSmooth: boolean): void => {
  const item = list.children[index]
  if (!item) return

  const [frame, cell] = [strip.getBoundingClientRect(), item.getBoundingClientRect()]
  const canMove = isSmooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  strip.scrollBy({
    left: cell.left + cell.width / 2 - (frame.left + frame.width / 2),
    top: cell.top + cell.height / 2 - (frame.top + frame.height / 2),
    behavior: canMove ? 'smooth' : 'instant',
  })
}

/** Край ряда растворяется только там, где за ним ещё есть маски. Пишем прямо в DOM: прокрутка не ждёт React. */
const markEdges = (strip: HTMLElement): void => {
  const { scrollLeft, scrollTop, clientWidth, clientHeight, scrollWidth, scrollHeight } = strip
  strip.toggleAttribute('data-more-before', scrollLeft > 1 || scrollTop > 1)
  strip.toggleAttribute(
    'data-more-after',
    scrollLeft + clientWidth < scrollWidth - 1 || scrollTop + clientHeight < scrollHeight - 1
  )
}
