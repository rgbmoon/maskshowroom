import type { ReactNode } from 'react'

import styles from './spoken.module.css'

type SpokenProps = {
  /** Главное сообщение страницы. Остальные звучат так же, но состоянием страницы не считаются. */
  isStatus?: boolean
  children: ReactNode
}

/** Текст только для программы чтения с экрана: она говорит его, когда он меняется. */
export const Spoken = ({ isStatus = false, children }: SpokenProps) => (
  <p role={isStatus ? 'status' : undefined} aria-live="polite" className={styles.spoken}>
    {children}
  </p>
)
