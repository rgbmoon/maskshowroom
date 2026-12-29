import type { ReactNode } from 'react'

import { Eyes } from './eyes.tsx'
import styles from './notice.module.css'

/** Страница из одного сообщения: заголовок, текст и ссылка или кнопка. */
export const Notice = ({ children }: { children: ReactNode }) => (
  <main className={styles.page}>
    <Eyes state="wink" className={styles.eyes} />
    <div className={styles.text}>{children}</div>
  </main>
)
