import { BUTTON_STYLE } from './styles'

type FailureNoticeProps = { text: string; onRetry?: () => void }

/** Сообщение об ошибке на месте содержимого, с повтором, если он имеет смысл. */
export const FailureNotice = ({ text, onRetry }: FailureNoticeProps) => (
  <div role="alert" className="flex flex-col items-start gap-3">
    <p>{text}</p>
    {onRetry && (
      <button type="button" onClick={onRetry} className={BUTTON_STYLE.secondary}>
        Try again
      </button>
    )}
  </div>
)
