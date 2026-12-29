import { observer } from 'mobx-react-lite'
import { useRef } from 'react'

import { PICTURES_STATUS } from '#src/stores/admin/constants'
import type { EditorStore } from '#src/stores/admin/editor'

import { BUTTON_STYLE, ERROR_STYLE } from './styles'
import { describeFailure, describePicturesProblem } from './texts'

/** Чем закончились сохранение и съёмка картинок. */
export const SaveState = observer(function SaveState({ editor }: { editor: EditorStore }) {
  const { saveFailure, pictures } = editor
  const status = useRef<HTMLParagraphElement>(null)

  return (
    <>
      <p ref={status} role="status" tabIndex={-1} className="text-sm text-gray-600 outline-none">
        {describe(editor)}
      </p>
      {saveFailure && (
        <p role="alert" className={`w-full ${ERROR_STYLE}`}>
          {describeFailure(saveFailure)}
        </p>
      )}
      {pictures.problem && (
        <div className="flex w-full flex-col items-start gap-2">
          <p role="alert" className={ERROR_STYLE}>
            {describePicturesProblem(pictures.problem)}
          </p>
          {pictures.problem.kind !== 'no_3d' && (
            <button
              type="button"
              onClick={() => {
                // Кнопка исчезает вместе с фокусом
                status.current?.focus()
                void editor.retryPictures()
              }}
              className={BUTTON_STYLE.secondary}
            >
              Try again
            </button>
          )}
        </div>
      )}
    </>
  )
})

const describe = ({ isSaved, hasUnsaved, pictures }: EditorStore): string => {
  const saved = isSaved ? 'Saved. ' : ''
  if (pictures.isActive) return `${saved}Taking the pictures…`
  if (hasUnsaved) return 'Not saved yet.'
  return pictures.status === PICTURES_STATUS.ready ? `${saved}The new pictures are on the site.` : saved.trim()
}
