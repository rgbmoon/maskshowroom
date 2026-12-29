import { useSyncExternalStore } from 'react'

/** Выполняется ли условие CSS; следит и за сменой на ходу. */
export const useMediaQuery = (query: string): boolean =>
  useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches
  )

export const useReducedMotion = (): boolean => useMediaQuery('(prefers-reduced-motion: reduce)')
