import { configure } from 'mobx'
import { describe, expect, it } from 'vitest'

import { ApiRequestError } from '#src/api/api-request-error'
import { SESSION_STATUS } from '#src/stores/admin/constants'
import { SessionStore } from '#src/stores/admin/session'
import type { SessionSource } from '#src/stores/admin/types'
import { toFailure } from '#src/stores/admin/utils'
import { SESSION_USER_FIXTURE } from '@maskshowroom/contracts/fixtures/auth'

import { createDeferred, settle } from './deferred'

configure({ enforceActions: 'always' })

const UNAUTHORIZED = new ApiRequestError('Sign in first', { status: 401, code: 'unauthorized' })
const OFFLINE = new ApiRequestError('Network request failed')
const CREDENTIALS = { login: 'admin', password: 'secret' }

const setup = () => {
  const me = createDeferred<Parameters<SessionSource['me']>, { login: string }>()
  const login = createDeferred<Parameters<SessionSource['login']>, { login: string }>()
  const logout = createDeferred<Parameters<SessionSource['logout']>, void>()
  const store = new SessionStore({ me: me.method, login: login.method, logout: logout.method })
  return { store, me: me.calls, login: login.calls, logout: logout.calls }
}

const setupSignedIn = async () => {
  const context = setup()
  void context.store.check()
  context.me[0].resolve(SESSION_USER_FIXTURE)
  await settle()
  return context
}

describe('SessionStore', () => {
  it.each([
    { name: 'no session', error: UNAUTHORIZED, status: SESSION_STATUS.signedOut },
    { name: 'no connection', error: OFFLINE, status: SESSION_STATUS.failed },
  ])('tells $name apart and recovers on the next check', async ({ error, status }) => {
    const { store, me } = setup()
    void store.check()
    expect(store.status).toBe(SESSION_STATUS.unknown)
    me[0].reject(error)
    await settle()
    expect(store).toMatchObject({ status, isSignedIn: false, isExpired: false })

    void store.check()
    me[1].resolve(SESSION_USER_FIXTURE)
    await settle()
    expect(store).toMatchObject({ isSignedIn: true, login: SESSION_USER_FIXTURE.login })
  })

  it('ignores the answer to an outdated check', async () => {
    const { store, me } = setup()
    void store.check()
    void store.check()
    me[1].resolve(SESSION_USER_FIXTURE)
    me[0].reject(UNAUTHORIZED)
    await settle()

    expect(store.isSignedIn).toBe(true)
  })

  it('keeps the reason of a failed sign-in until the next success', async () => {
    const { store, login } = setup()
    void store.signIn(CREDENTIALS)
    // Второе нажатие, пока идёт первое
    void store.signIn(CREDENTIALS)
    expect(login).toHaveLength(1)
    login[0].reject(new ApiRequestError('Wrong', { status: 401, code: 'invalid_credentials' }))
    await settle()
    expect(store).toMatchObject({ isSignedIn: false, isSigningIn: false })
    expect(store.signInFailure?.reason).toBe('invalid_credentials')

    void store.signIn(CREDENTIALS)
    login[1].resolve(SESSION_USER_FIXTURE)
    await settle()
    expect(store).toMatchObject({ isSignedIn: true, signInFailure: null })
  })

  it('ends the session on 401 from any request and only on it', async () => {
    const { store } = await setupSignedIn()
    store.notice(toFailure(OFFLINE))
    expect(store.isSignedIn).toBe(true)

    // Ответ прокси без тела по контракту
    store.notice(toFailure(new ApiRequestError('Unexpected', { status: 401 })))
    expect(store).toMatchObject({ status: SESSION_STATUS.signedOut, isExpired: true, login: null })
  })

  it('stays signed in when signing out fails and does not call it an expiry when it works', async () => {
    const { store, logout } = await setupSignedIn()
    const failing = store.signOut()
    logout[0].reject(OFFLINE)
    expect(await failing).toBe(false)
    expect(store.isSignedIn).toBe(true)
    expect(store.signOutFailure?.reason).toBe('network')

    const leaving = store.signOut()
    logout[1].resolve()
    expect(await leaving).toBe(true)
    expect(store).toMatchObject({ isSignedIn: false, isExpired: false, signOutFailure: null })
  })
})
