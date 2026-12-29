import { observer } from 'mobx-react-lite'
import { Navigate, Outlet, useLocation } from 'react-router'

import type { SessionStore } from '#src/stores/admin/session'

import { loginPathFor } from './utils'

/** Страницы только для администратора: без сессии ведёт на вход и запоминает, куда шли. */
export const SignedIn = observer(function SignedIn({ session }: { session: SessionStore }) {
  const { pathname, search } = useLocation()
  return session.isSignedIn ? <Outlet /> : <Navigate to={loginPathFor(pathname + search)} replace />
})
