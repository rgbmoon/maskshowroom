import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

import { BUTTON_STYLE, ERROR_STYLE } from './styles'

type ConfirmDialogProps = {
  title: string
  children: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
  /** Действие идёт: закрыть окно и нажать ещё раз нельзя. */
  isBusy?: boolean
  error?: string | null
}

/** Вопрос перед необратимым действием. Показан, пока смонтирован; фокус после закрытия возвращает сам браузер. */
export const ConfirmDialog = ({
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  isBusy = false,
  error = null,
}: ConfirmDialogProps) => {
  const id = useId()
  const ref = useRef<HTMLDialogElement>(null)

  // Layout-эффект: закрыть окно надо, пока оно ещё в документе, иначе фокус не вернётся
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      closedby={isBusy ? 'none' : 'closerequest'}
      onCancel={(event) => {
        event.preventDefault()
        if (!isBusy) onCancel()
      }}
      onClose={(event) => {
        // Второй Esc подряд браузер отменить не даёт
        if (!event.currentTarget.open) onCancel()
      }}
      className="pointer-events-auto m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg p-6 shadow-xl backdrop:bg-black/50"
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold break-words">
        {title}
      </h2>
      <div id={`${id}-text`} className="mt-2 text-sm text-gray-700">
        {children}
      </div>
      {error !== null && (
        <p role="alert" className={`mt-3 ${ERROR_STYLE}`}>
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        {/* Первая кнопка получает фокус, поэтому первой стоит безопасная */}
        <button type="button" disabled={isBusy} onClick={onCancel} className={BUTTON_STYLE.secondary}>
          {cancelLabel}
        </button>
        <button type="button" aria-disabled={isBusy} onClick={onConfirm} className={BUTTON_STYLE.danger}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
