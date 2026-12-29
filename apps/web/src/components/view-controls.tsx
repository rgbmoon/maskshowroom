import { observer } from 'mobx-react-lite'
import type { ReactNode, Ref } from 'react'

import type { ViewStore } from '#src/stores/view'
import { VIEW_PLAN } from '#src/stores/view-constants'

import { BUTTON_TURN } from './constants'
import { Icon } from './icon.tsx'
import { PANEL } from './use-insets'
import { togglePlan } from './utils'
import styles from './view-controls.module.css'

type ViewControlsProps = {
  view: ViewStore
  /** Маска на сцене: есть что крутить. */
  isShown: boolean
  onHelp: () => void
  helpRef: Ref<HTMLButtonElement>
}

/** Кнопки вида: всё, что умеют жесты, доступно и без них. */
export const ViewControls = observer(function ViewControls({ view, isShown, onHelp, helpRef }: ViewControlsProps) {
  const isFull = view.plan === VIEW_PLAN.full
  const plan = isFull ? 'Close up' : 'Full figure'

  return (
    <div {...PANEL} role="group" aria-label="View" className={styles.controls}>
      <ViewButton label="Turn left" isEnabled={isShown} onClick={() => view.turnBy(-BUTTON_TURN)}>
        <Icon name="left" />
      </ViewButton>
      <ViewButton label="Turn right" isEnabled={isShown} onClick={() => view.turnBy(BUTTON_TURN)}>
        <Icon name="right" />
      </ViewButton>
      <ViewButton label="Zoom out" isEnabled={isShown && view.canZoomOut} onClick={() => view.zoomOut()}>
        <Icon name="farther" />
      </ViewButton>
      <ViewButton label="Zoom in" isEnabled={isShown && view.canZoomIn} onClick={() => view.zoomIn()}>
        <Icon name="closer" />
      </ViewButton>
      <ViewButton label={plan} isEnabled={isShown} onClick={() => togglePlan(view)} className={styles.plan}>
        <Icon name={isFull ? 'close' : 'full'} />
        <span>{plan}</span>
      </ViewButton>
      <ViewButton label="Help" isEnabled onClick={onHelp} buttonRef={helpRef}>
        <Icon name="help" />
      </ViewButton>
    </div>
  )
})

type ViewButtonProps = {
  label: string
  /** Выключенная кнопка остаётся в обходе клавишей Tab: фокус с неё не пропадает. */
  isEnabled: boolean
  onClick: () => void
  buttonRef?: Ref<HTMLButtonElement>
  className?: string
  children: ReactNode
}

const ViewButton = ({ label, isEnabled, onClick, buttonRef, className, children }: ViewButtonProps) => (
  <button
    ref={buttonRef}
    type="button"
    aria-label={label}
    title={label}
    aria-disabled={!isEnabled || undefined}
    onClick={isEnabled ? onClick : undefined}
    className={className}
  >
    {children}
  </button>
)
