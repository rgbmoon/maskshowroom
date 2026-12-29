import { useEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Не даёт щипку над панелями увеличить всю страницу. Пальцы останавливает `touch-action` в стилях, здесь — щипок на
 * трекпаде: он приходит колесом с Ctrl, а в Safari своими событиями.
 */
export const usePageZoomGuard = (page: RefObject<HTMLElement | null>): void => {
  useEffect(() => {
    const root = page.current
    if (!root) return

    const listening = new AbortController()
    const options = { signal: listening.signal, passive: false }
    const refuse = (event: Event) => event.preventDefault()
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault()
    }
    root.addEventListener('wheel', onWheel, options)
    root.addEventListener('gesturestart', refuse, options)
    root.addEventListener('gesturechange', refuse, options)
    return () => listening.abort()
  }, [page])
}
