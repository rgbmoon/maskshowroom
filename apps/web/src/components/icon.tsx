import styles from './icon.module.css'

const PATHS = {
  back: 'M23 13H4M12 5l-8 8 8 8',
  left: 'M22 9c0 5-4 8-8.5 8S5 14 5 8M1 12.5l4-5 4.5 4.5',
  right: 'M4 9c0 5 4 8 8.5 8S21 14 21 8M25 12.5l-4-5-4.5 4.5',
  farther: 'M5 13h16',
  closer: 'M5 13h16M13 5v16',
  full: 'M13 3.5a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4ZM9 23v-6l-2.5-.5 2.5-5h8l2.5 5L17 17v6',
  close: 'M5 6c5-2 11-2 16 0 0 8-2 13-8 16C7 19 5 14 5 6ZM8.5 11.5c1.5-1 2.5-.6 3 .6M17.5 11.5c-1.5-1-2.5-.6-3 .6',
  help: 'M9 10c0-5 8-5 8 0 0 3-4 3-4 6M13 20v1.5',
  cross: 'M6 6l14 14M20 6L6 20',
} as const

/** Значок кнопки: линия цвета текста. Подпись даёт сама кнопка. */
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 26 26" aria-hidden="true" className={styles.icon}>
    <path d={PATHS[name]} />
  </svg>
)
