import { observer } from 'mobx-react-lite'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

import type { TourStore } from '#src/stores/tour'

import styles from './help.module.css'
import { Icon } from './icon.tsx'

type HelpProps = {
  tour: TourStore
  /** Маска на сцене: показать и сбросить есть что. */
  isShown: boolean
  onShow: () => void
  onReset: () => void
  onClose: () => void
}

/** Помощь: жесты, клавиши и повтор тура. Окно родное, поэтому фокус держит сам браузер. */
export const Help = observer(function Help({ tour, isShown, onShow, onReset, onClose }: HelpProps) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const close = () => dialog.current?.close()
  /** Сначала закрывает окно: вид меняется там, где его уже видно. */
  const closeAnd = (act: () => void) => () => {
    close()
    act()
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="help-title"
      className={styles.help}
      onClose={onClose}
      // Нажатие мимо окна приходит самому диалогу: содержимое закрывает его целиком
      onClick={({ target }) => {
        if (target === dialog.current) close()
      }}
    >
      <div className={styles.sheet}>
        <header>
          <h2 id="help-title">How to look around</h2>
          <button type="button" aria-label="Close help" className={styles.cross} onClick={close}>
            <Icon name="cross" />
          </button>
        </header>

        <div className={styles.columns}>
          <section>
            <h3>Touch</h3>
            <ul>
              <Gesture name="Turn">Drag with one finger. The body follows the finger.</Gesture>
              <Gesture name="Zoom">Spread two fingers, or tap twice for the mask.</Gesture>
              <Gesture name="Full figure">Pinch two fingers together.</Gesture>
              <Gesture name="Change the mask">Tap one in the row.</Gesture>
            </ul>
            <h3>Mouse</h3>
            <ul>
              <Gesture name="Turn">Drag the figure.</Gesture>
              <Gesture name="Zoom">Scroll up, or double-click for the mask.</Gesture>
              <Gesture name="Full figure">Scroll down.</Gesture>
              <Gesture name="Change the mask">Click one in the row.</Gesture>
            </ul>
          </section>

          <section>
            <h3 id="help-keys">Keyboard</h3>
            <table aria-labelledby="help-keys">
              <tbody>
                <KeyRow keys={['←', '→']}>Turn, faster with Shift</KeyRow>
                <KeyRow keys={['↑', '↓']}>Tilt the view</KeyRow>
                <KeyRow keys={['+', '−']}>Zoom</KeyRow>
                <KeyRow keys={['F']}>Full figure or close-up</KeyRow>
                <KeyRow keys={['N', 'P']} isChoice>
                  Next or previous mask
                </KeyRow>
                <KeyRow keys={['0']}>Reset the view</KeyRow>
                <KeyRow keys={['?', 'H']} isChoice>
                  This help
                </KeyRow>
                <KeyRow keys={['Esc']}>Step back, then all masks</KeyRow>
              </tbody>
            </table>
            <p>In the row of masks, arrows move between them and Enter puts one on.</p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={tour.singleKeys}
                onChange={({ target }) => tour.setSingleKeys(target.checked)}
              />
              Use single-key shortcuts
            </label>
          </section>
        </div>

        {isShown && (
          <footer>
            <button type="button" onClick={closeAnd(onShow)}>
              Show me on the figure
            </button>
            <button type="button" className={styles.quiet} onClick={closeAnd(onReset)}>
              Reset the view
            </button>
          </footer>
        )}
      </div>
    </dialog>
  )
})

const Gesture = ({ name, children }: { name: string; children: ReactNode }) => (
  <li>
    <strong>{name}</strong> {children}
  </li>
)

type KeyRowProps = {
  keys: string[]
  /** Клавиши делают одно и то же: между ними «or». */
  isChoice?: boolean
  children: ReactNode
}

const KeyRow = ({ keys, isChoice = false, children }: KeyRowProps) => (
  <tr>
    <th scope="row">
      {keys.map((key, index) => (
        <span key={key}>
          {index > 0 && (isChoice ? ' or ' : ' ')}
          <kbd>{key}</kbd>
        </span>
      ))}
    </th>
    <td>{children}</td>
  </tr>
)
