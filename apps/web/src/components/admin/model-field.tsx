import { observer } from 'mobx-react-lite'
import { useId, useLayoutEffect, useRef } from 'react'

import { UPLOAD_STATUS } from '#src/stores/admin/constants'
import type { EditorStore } from '#src/stores/admin/editor'
import { MODEL_CONTENT_TYPE, MODEL_MAX_BYTES } from '@maskshowroom/contracts/constants'

import { BUTTON_STYLE, ERROR_STYLE } from './styles'
import { describeUploadFailure, FILE_PROBLEM_TEXT, MODEL_PROBLEM_TEXT } from './texts'
import { useFileDrop } from './use-file-drop'

/** Файл модели: выбор, перетаскивание, прогресс отправки и отказы. */
export const ModelField = observer(function ModelField({ editor }: { editor: EditorStore }) {
  const { upload, model, problems } = editor
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const isOver = useFileDrop((file) => void editor.chooseFile(file))
  const error = errorOf(editor)

  // Кнопки «Cancel» и «Try again» исчезают вместе с фокусом: возвращаем его к выбору файла
  const wasActive = useRef(upload.isActive)
  useLayoutEffect(() => {
    if (wasActive.current === upload.isActive) return
    wasActive.current = upload.isActive
    if (document.activeElement === document.body) input.current?.focus({ preventScroll: true })
  }, [upload.isActive])

  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">Model</span>
      <div
        className={`flex flex-col items-start gap-3 rounded-md border border-dashed p-4 ${
          isOver ? 'border-blue-700 bg-blue-50' : 'border-gray-400'
        }`}
      >
        <input
          ref={input}
          id={id}
          type="file"
          accept={`.glb,${MODEL_CONTENT_TYPE}`}
          aria-invalid={error !== null}
          aria-describedby={error === null ? `${id}-hint` : `${id}-error ${id}-hint`}
          onChange={({ target }) => {
            const file = target.files?.[0]
            // Иначе повторный выбор того же файла браузер не заметит
            target.value = ''
            if (file) void editor.chooseFile(file)
          }}
          className="peer sr-only"
        />
        <label
          htmlFor={id}
          className={`${BUTTON_STYLE.secondary} peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700`}
        >
          {model ? 'Replace the model file' : 'Choose a model file'}
        </label>
        <p id={`${id}-hint`} className="text-sm text-gray-600">
          One GLB file, up to {MODEL_MAX_BYTES / 1024 / 1024} MB. You can also drop it on the page.
        </p>
        <UploadState editor={editor} />
      </div>
      {error !== null && (
        <div className="flex flex-col items-start gap-2">
          <p id={`${id}-error`} role="alert" className={`${ERROR_STYLE} max-w-full break-words`}>
            {error}
          </p>
          {upload.canRetry && (
            <button type="button" onClick={() => void editor.retryUpload()} className={BUTTON_STYLE.secondary}>
              Try again
            </button>
          )}
        </div>
      )}
      {!upload.isActive && error === null && problems.model === null && model && (
        <p role="status" className="text-sm text-gray-600">
          The model is on the server.
        </p>
      )}
    </div>
  )
})

const UploadState = observer(function UploadState({ editor: { upload } }: { editor: EditorStore }) {
  if (!upload.isActive) return null

  const isProcessing = upload.status === UPLOAD_STATUS.processing
  const percent = Math.floor(upload.progress * 100)
  return (
    <div className="flex w-full flex-col items-start gap-2">
      <p className="w-full truncate text-sm font-medium">{upload.fileName}</p>
      <p role="status" className="text-sm">
        {isProcessing ? 'Processing the model… It can take up to a minute.' : 'Sending the file…'}
      </p>
      {isProcessing ? (
        <progress aria-label="Processing" className="w-full" />
      ) : (
        <div className="flex w-full items-center gap-3">
          <progress aria-label="Upload" value={upload.progress} className="grow" />
          <span className="w-10 text-right text-sm tabular-nums">{percent}%</span>
        </div>
      )}
      <button type="button" onClick={() => upload.cancel()} className={BUTTON_STYLE.secondary}>
        Cancel the upload
      </button>
    </div>
  )
})

const errorOf = ({ upload, problems }: EditorStore): string | null => {
  if (upload.problem) return FILE_PROBLEM_TEXT[upload.problem]
  if (upload.failure) return describeUploadFailure(upload.failure)
  return problems.model && MODEL_PROBLEM_TEXT[problems.model]
}
