import { observer } from 'mobx-react-lite'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'

import { ConfirmDialog } from '#src/components/admin/confirm-dialog.tsx'
import { FailureNotice } from '#src/components/admin/failure-notice.tsx'
import { Heading } from '#src/components/admin/heading.tsx'
import { BUTTON_STYLE, LINK_STYLE } from '#src/components/admin/styles'
import { describeFailure } from '#src/components/admin/texts'
import { LOAD_STATUS } from '#src/stores/admin/constants'
import type { ShowroomListStore } from '#src/stores/admin/showroom-list'
import type { ShowroomItem } from '#src/stores/admin/types'

import { ADMIN_PATH, NEW_SHOWROOM_PATH } from './constants'

const DATE_FORMAT = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })

const NOTICE_TEXT = { created: 'is on the site.', deleted: 'was deleted.' } as const

/** Список шоурумов. */
export const ShowroomListPage = observer(function ShowroomListPage({ list }: { list: ShowroomListStore }) {
  const { deletion, notice } = list
  const noticeRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    void list.load()
    return () => list.leave()
  }, [list])

  // Вместе с записью исчезает и кнопка, на которой был фокус: переводим его на сообщение
  useEffect(() => {
    if (notice?.kind === 'deleted') noticeRef.current?.focus()
  }, [notice])

  return (
    <main className="pointer-events-auto mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Heading>Showrooms</Heading>
        <Link to={NEW_SHOWROOM_PATH} className={BUTTON_STYLE.primary}>
          New showroom
        </Link>
      </div>
      {notice && (
        <p
          ref={noticeRef}
          role="status"
          tabIndex={-1}
          className="rounded-md bg-green-50 p-3 text-sm break-words text-green-900 outline-none"
        >
          “{notice.title}” {NOTICE_TEXT[notice.kind]}
        </p>
      )}

      <ListContent list={list} />

      {deletion && (
        <ConfirmDialog
          title={`Delete “${deletion.title}”?`}
          confirmLabel={deletion.isRunning ? 'Deleting…' : 'Delete'}
          cancelLabel="Cancel"
          isBusy={deletion.isRunning}
          error={deletion.failure && describeFailure(deletion.failure)}
          onCancel={() => list.cancelDeletion()}
          onConfirm={() => void list.confirmDeletion()}
        >
          <p>
            The mask disappears from the site at once. Its model is deleted from the server in a day, unless another
            showroom uses it.
          </p>
        </ConfirmDialog>
      )}
    </main>
  )
})

const ListContent = observer(function ListContent({ list }: { list: ShowroomListStore }) {
  switch (list.status) {
    case LOAD_STATUS.loading:
      return <p role="status">Loading the showrooms…</p>
    case LOAD_STATUS.failed:
      return <FailureNotice text="Could not load the showrooms." onRetry={() => void list.load()} />
    case LOAD_STATUS.ready:
      return list.items.length === 0 ? (
        <p>No showrooms yet. Add the first one.</p>
      ) : (
        <ul aria-label="Showrooms" className="divide-y divide-gray-200 border-y border-gray-200">
          {list.items.map((item) => (
            <ShowroomRow key={item.id} item={item} onDelete={() => list.askDeletion(item)} />
          ))}
        </ul>
      )
  }
})

const ShowroomRow = ({ item, onDelete }: { item: ShowroomItem; onDelete: () => void }) => {
  const { id, title, roomColor, previewUrl, cutoutUrl, updatedAt } = item

  return (
    <li className="flex items-center gap-4 py-3">
      <span
        aria-hidden="true"
        className="size-14 shrink-0 overflow-hidden rounded-md border border-black/10"
        style={{ backgroundColor: roomColor }}
      >
        {previewUrl !== null && <img src={previewUrl} alt="" loading="lazy" className="size-full object-cover" />}
      </span>
      <div className="min-w-0 grow">
        <Link to={`${ADMIN_PATH}/${id}`} className={`${LINK_STYLE} font-medium break-words`}>
          {title}
        </Link>
        <p className="text-sm text-gray-600">
          Changed <time dateTime={updatedAt}>{DATE_FORMAT.format(new Date(updatedAt))}</time>
        </p>
        {(previewUrl === null || cutoutUrl === null) && (
          <p className="text-sm text-amber-800">No pictures on the site. Open the mask to take them.</p>
        )}
      </div>
      <button type="button" aria-label={`Delete “${title}”`} onClick={onDelete} className={BUTTON_STYLE.secondary}>
        Delete
      </button>
    </li>
  )
}
