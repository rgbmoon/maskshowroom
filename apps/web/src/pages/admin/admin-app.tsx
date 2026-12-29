import './admin.css'

import { Route, Routes } from 'react-router'

import { NotFoundPage } from '#src/pages/not-found.tsx'
import type { EditorStore } from '#src/stores/admin/editor'
import type { SessionStore } from '#src/stores/admin/session'
import type { ShowroomListStore } from '#src/stores/admin/showroom-list'
import type { MaskStore } from '#src/stores/mask'

import { LoginPage } from './login.tsx'
import { AdminShell } from './shell.tsx'
import { ShowroomListPage } from './showroom-list.tsx'
import { ShowroomPage } from './showroom.tsx'
import { SignedIn } from './signed-in.tsx'

// Привязки едут в том же чанке, что и страницы
export { adminModule } from '#src/stores/admin/admin-module'

type AdminAppProps = {
  session: SessionStore
  list: ShowroomListStore
  editor: EditorStore
  mask: MaskStore
  /** Открыта форма: пора загрузить сцену. */
  onPreviewNeeded: () => void
}

/** Админ-панель: все страницы под `/admin`. */
export const AdminApp = ({ session, list, editor, mask, onPreviewNeeded }: AdminAppProps) => {
  const form = <ShowroomPage editor={editor} list={list} mask={mask} onPreviewNeeded={onPreviewNeeded} />

  return (
    <Routes>
      <Route element={<AdminShell session={session} editor={editor} />}>
        <Route path="login" element={<LoginPage session={session} editor={editor} />} />
        <Route element={<SignedIn session={session} />}>
          <Route index element={<ShowroomListPage list={list} />} />
          <Route path="new" element={form} />
          <Route path=":id" element={form} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
