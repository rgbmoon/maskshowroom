import { observer } from 'mobx-react-lite'
import { useEffect, useState } from 'react'
import { Link, Outlet, useBlocker } from 'react-router'

import { ConfirmDialog } from '#src/components/admin/confirm-dialog.tsx'
import { FailureNotice } from '#src/components/admin/failure-notice.tsx'
import { LINK_STYLE } from '#src/components/admin/styles'
import { SESSION_STATUS } from '#src/stores/admin/constants'
import type { EditorStore } from '#src/stores/admin/editor'
import type { SessionStore } from '#src/stores/admin/session'

import { ADMIN_PATH, LOGIN_PATH } from './constants'

/** Рамка панели: шапка, проверка сессии и вопрос о несохранённых изменениях. */
export const AdminShell = observer(function AdminShell({
  session,
  editor,
}: {
  session: SessionStore
  editor: EditorStore
}) {
  const [isLeaving, setIsLeaving] = useState(false)
  // Со входа и на вход после конца сессии пускаем без вопросов: введённое в форме сохраняется
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (editor.hasUnsaved || editor.pictures.isActive) &&
      session.isSignedIn &&
      currentLocation.pathname !== LOGIN_PATH &&
      currentLocation.pathname !== nextLocation.pathname &&
      // Созданный шоурум получает свой адрес, форма при этом остаётся
      nextLocation.pathname !== `${ADMIN_PATH}/${editor.id}`
  )

  useEffect(() => {
    void session.check()
  }, [session])

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (editor.hasUnsaved || editor.pictures.isActive) event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [editor])

  const signOut = async () => {
    setIsLeaving(false)
    // Если выйти не удалось, форма остаётся как была
    if (await session.signOut()) editor.discard()
  }

  return (
    <div className="pointer-events-none flex min-h-dvh flex-col text-gray-900">
      {session.isSignedIn && (
        <header className="pointer-events-auto flex h-(--admin-header) shrink-0 items-center justify-between gap-4 border-b border-gray-300 bg-white px-4 text-sm">
          <nav aria-label="Admin" className="flex items-center gap-4">
            <Link to={ADMIN_PATH} className={LINK_STYLE}>
              Showrooms
            </Link>
            {/* Обычный переход: у сайта и панели разные стили */}
            <a href="/" className={LINK_STYLE}>
              View the site
            </a>
          </nav>
          <div className="flex min-w-0 items-center gap-4">
            <span className="hidden truncate text-gray-600 sm:inline">{session.login}</span>
            <button
              type="button"
              aria-disabled={session.isSigningOut}
              onClick={() => (editor.hasUnsaved || editor.pictures.isActive ? setIsLeaving(true) : void signOut())}
              className={`${LINK_STYLE} min-h-10 cursor-pointer whitespace-nowrap`}
            >
              Sign out
            </button>
          </div>
        </header>
      )}
      {session.signOutFailure && (
        <p role="alert" className="pointer-events-auto relative z-10 bg-red-50 px-4 py-2 text-sm text-red-700">
          Could not sign out. Check the connection and try again.
        </p>
      )}

      <SessionGate session={session} />

      {(isLeaving || blocker.state === 'blocked') && (
        <ConfirmDialog
          title={editor.hasUnsaved ? 'Leave without saving?' : 'Leave without the pictures?'}
          confirmLabel="Leave"
          cancelLabel="Stay"
          onCancel={() => {
            setIsLeaving(false)
            blocker.reset?.()
          }}
          onConfirm={() => {
            if (blocker.state !== 'blocked') {
              void signOut()
              return
            }
            editor.discard()
            blocker.proceed()
          }}
        >
          {editor.hasUnsaved ? (
            <p>The changes in this showroom are not saved and will be lost.</p>
          ) : (
            <p>The mask is saved, but its pictures are not on the site yet. Wait a little to keep them.</p>
          )}
        </ConfirmDialog>
      )}
    </div>
  )
})

const SessionGate = observer(function SessionGate({ session }: { session: SessionStore }) {
  switch (session.status) {
    case SESSION_STATUS.unknown:
      return (
        <p role="status" className="p-4">
          Loading…
        </p>
      )
    case SESSION_STATUS.failed:
      return (
        <div className="pointer-events-auto p-4">
          <FailureNotice
            text="Could not reach the server. Check the connection and try again."
            onRetry={() => void session.check()}
          />
        </div>
      )
    case SESSION_STATUS.signedIn:
    case SESSION_STATUS.signedOut:
      return <Outlet />
  }
})
