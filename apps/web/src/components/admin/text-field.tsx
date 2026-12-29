import { useId } from 'react'
import type { ComponentProps } from 'react'

import { ERROR_STYLE, INPUT_STYLE } from './styles'

type TextFieldProps = ComponentProps<'input'> & { label: string; error: string | null }

/** Поле с подписью и ошибкой под ним. */
export const TextField = ({ label, error, 'aria-describedby': describedBy, ...input }: TextFieldProps) => {
  const id = useId()
  const errorId = `${id}-error`

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        {...input}
        id={id}
        aria-invalid={error !== null}
        aria-describedby={error === null ? describedBy : errorId}
        className={INPUT_STYLE}
      />
      {error !== null && (
        <p id={errorId} className={ERROR_STYLE}>
          {error}
        </p>
      )}
    </div>
  )
}
