import { observer } from 'mobx-react-lite'
import { useEffect, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'

import { BUTTON_STYLE, ERROR_STYLE } from '#src/components/admin/styles'
import { TextField } from '#src/components/admin/text-field.tsx'
import { describeSignInFailure } from '#src/components/admin/texts'
import type { EditorStore } from '#src/stores/admin/editor'
import type { SessionStore } from '#src/stores/admin/session'

import { resolveNextPath } from './utils'

/** Вход администратора. После входа возвращает на страницу, с которой сюда привели. */
export const LoginPage = observer(function LoginPage({
  session,
  editor,
}: {
  session: SessionStore
  editor: EditorStore
}) {
  const [params] = useSearchParams()
  const [isChecked, setIsChecked] = useState(false)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const { signInFailure: failure } = session

  useEffect(() => {
    document.title = 'Sign in · Mask showroom'
    form.current?.querySelector('input')?.focus()
  }, [])
  useEffect(() => {
    if (failure) form.current?.querySelector<HTMLInputElement>('input[type=password]')?.select()
  }, [failure])

  if (session.isSignedIn) return <Navigate to={resolveNextPath(params.get('next'), window.location.origin)} replace />

  const submit = () => {
    setIsChecked(true)
    const empty = [login.trim(), password].indexOf('')
    if (empty !== -1) form.current?.querySelectorAll('input')[empty].focus()
    else void session.signIn({ login, password })
  }

  return (
    <main className="pointer-events-auto mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-12">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      {session.isExpired && (
        <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Your session has ended. Sign in to continue.
          {editor.hasUnsaved && ' Your unsaved changes are kept until you close this page.'}
        </p>
      )}
      <form
        ref={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className="flex flex-col gap-4"
      >
        <TextField
          label="Login"
          name="login"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={login}
          onChange={({ target }) => setLogin(target.value)}
          error={isChecked && login.trim() === '' ? 'Enter your login.' : null}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={({ target }) => setPassword(target.value)}
          error={isChecked && password === '' ? 'Enter your password.' : null}
          aria-describedby={failure ? 'sign-in-failure' : undefined}
        />
        {failure && (
          <p id="sign-in-failure" role="alert" className={ERROR_STYLE}>
            {describeSignInFailure(failure)}
          </p>
        )}
        <button type="submit" aria-disabled={session.isSigningIn} className={BUTTON_STYLE.primary}>
          {session.isSigningIn ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
})
