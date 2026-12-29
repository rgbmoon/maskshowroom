import styles from './eyes.module.css'
import type { EyesState } from './types'

/** Левый глаз от внешнего угла к внутреннему и обратно; правый — его отражение. */
const EYE = 'M0 7.5C28-7 62 0 100 34.1C60 57 10 38 0 7.5Z'

/** Знак сайта: две прорези. Растягивается по размеру, который задаёт `className`. */
export const Eyes = ({ state = 'open', className }: { state?: EyesState; className?: string }) => (
  <svg viewBox="0 0 236 44.6" preserveAspectRatio="none" aria-hidden="true" className={className} data-state={state}>
    <path d={EYE} className={styles.eye} />
    <g transform="matrix(-1 0 0 1 236 0)">
      <path d={EYE} className={styles.eye} />
    </g>
  </svg>
)
