import { observer } from 'mobx-react-lite'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { FailureNotice } from '#src/components/admin/failure-notice.tsx'
import { FitFields } from '#src/components/admin/fit-fields.tsx'
import { Heading } from '#src/components/admin/heading.tsx'
import { ModelField } from '#src/components/admin/model-field.tsx'
import { PicturesField } from '#src/components/admin/pictures-field.tsx'
import { PreviewState } from '#src/components/admin/preview-state.tsx'
import { SaveState } from '#src/components/admin/save-state.tsx'
import { BUTTON_STYLE, LINK_STYLE } from '#src/components/admin/styles'
import { TextField } from '#src/components/admin/text-field.tsx'
import { TITLE_PROBLEM_TEXT } from '#src/components/admin/texts'
import { LOAD_STATUS } from '#src/stores/admin/constants'
import type { EditorStore } from '#src/stores/admin/editor'
import type { ShowroomListStore } from '#src/stores/admin/showroom-list'
import type { MaskStore } from '#src/stores/mask'

import { ADMIN_PATH } from './constants'
import { MaskReport } from './mask-report.tsx'
import { UploadChecklist } from './upload-checklist.tsx'
import { VersionSwitch } from './version-switch.tsx'

type ShowroomPageProps = {
  editor: EditorStore
  list: ShowroomListStore
  mask: MaskStore
  onPreviewNeeded: () => void
}

/** Создание и правка шоурума: слева сцена, справа форма, на узком экране — одно под другим. */
export const ShowroomPage = observer(function ShowroomPage({ editor, list, mask, onPreviewNeeded }: ShowroomPageProps) {
  const { id = null } = useParams()

  useEffect(() => {
    list.announce(null)
    void editor.open(id)
  }, [editor, list, id])
  // Отдельно от открытия: когда созданный шоурум получает свой адрес, форма не закрывается
  useEffect(() => () => editor.close(), [editor])

  const isCurrent = editor.isOpen && (editor.openedId === id || editor.id === id)
  if (!isCurrent || editor.status === LOAD_STATUS.loading) {
    return (
      <Message>
        <p role="status">Loading the showroom…</p>
      </Message>
    )
  }
  if (editor.status === LOAD_STATUS.failed) return <LoadFailure editor={editor} />
  return <Workspace editor={editor} list={list} mask={mask} onPreviewNeeded={onPreviewNeeded} />
})

const Message = ({ children }: { children: ReactNode }) => (
  <main className="pointer-events-auto mx-auto flex w-full max-w-3xl flex-col items-start gap-4 p-4 sm:py-8">
    {children}
  </main>
)

const LoadFailure = observer(function LoadFailure({ editor }: { editor: EditorStore }) {
  const reason = editor.loadFailure?.reason
  // Адрес с негодным id сервер отклоняет как неверный запрос
  const isMissing = reason === 'not_found' || reason === 'validation_failed'

  return (
    <Message>
      <Heading>{isMissing ? 'Showroom not found' : 'Showroom'}</Heading>
      {isMissing ? (
        <p>There is no such showroom: it may have been deleted.</p>
      ) : (
        <FailureNotice text="Could not load the showroom." onRetry={() => void editor.reload()} />
      )}
      <Link to={ADMIN_PATH} className={LINK_STYLE}>
        All showrooms
      </Link>
    </Message>
  )
})

const Workspace = observer(function Workspace({ editor, list, mask, onPreviewNeeded }: ShowroomPageProps) {
  const navigate = useNavigate()
  const form = useRef<HTMLFormElement>(null)
  const { title, problems, refusals } = editor

  useEffect(onPreviewNeeded, [onPreviewNeeded])

  // Форму не дали сохранить её поля: ведём к первому из них
  const seenRefusals = useRef(refusals)
  useEffect(() => {
    if (seenRefusals.current === refusals) return
    seenRefusals.current = refusals
    form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [refusals])

  const save = async () => {
    const isNew = editor.id === null
    const saved = await editor.save()
    if (!saved) return
    // Шоурум уже на сайте: если перезагрузить страницу, откроется он, а не пустая форма
    if (isNew) await navigate(`${ADMIN_PATH}/${saved.id}`, { replace: true })

    const hasPictures = await editor.updatePictures()
    // Без картинок остаёмся: причина и повтор — рядом с кнопкой «Save»
    if (!isNew || !hasPictures || editor.hasUnsaved) return
    list.announce({ kind: 'created', title: saved.title })
    await navigate(ADMIN_PATH)
  }

  return (
    <div className="flex h-[calc(100dvh-var(--admin-header))] flex-col md:flex-row">
      {/* Место сцены: сам канвас лежит под интерфейсом, пустое место пропускает к нему жесты */}
      <div
        data-stage-slot
        className="flex h-(--admin-preview) shrink-0 flex-col items-center justify-end gap-3 p-4 md:h-auto md:min-w-0 md:grow"
      >
        <VersionSwitch editor={editor} />
        <PreviewState editor={editor} mask={mask} />
      </div>
      <form
        ref={form}
        noValidate
        aria-label="Showroom"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        className="pointer-events-auto flex min-h-0 grow flex-col border-gray-300 bg-white max-md:border-t md:w-(--admin-form) md:shrink-0 md:grow-0 md:border-l"
      >
        <div className="flex min-h-0 grow flex-col gap-6 overflow-y-auto p-4">
          <Heading>{editor.id === null ? 'New showroom' : 'Edit the showroom'}</Heading>
          <TextField
            label="Title"
            name="title"
            autoComplete="off"
            value={title}
            onChange={({ target }) => editor.setTitle(target.value)}
            error={problems.title && TITLE_PROBLEM_TEXT[problems.title]}
          />
          <UploadChecklist isOpen={editor.model === null} />
          <ModelField editor={editor} />
          <MaskReport editor={editor} />
          <PicturesField editor={editor} />
          <FitFields editor={editor} />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-300 p-4">
          <button type="submit" aria-disabled={editor.isSaving} className={BUTTON_STYLE.primary}>
            {editor.isSaving ? 'Saving…' : 'Save'}
          </button>
          <Link to={ADMIN_PATH} className={BUTTON_STYLE.secondary}>
            Back to the list
          </Link>
          <SaveState editor={editor} />
        </div>
      </form>
    </div>
  )
})
