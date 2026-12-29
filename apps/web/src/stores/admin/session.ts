import { inject, injectable } from 'inversify'
import { action, computed, makeObservable, observable, runInAction } from 'mobx'

import { TOKENS } from '#src/tokens'

import { SESSION_STATUS } from './constants'
import type { Credentials, Failure, SessionSource, SessionStatus } from './types'
import { toFailure } from './utils'

/** Сессия администратора. Остальные сторы панели сообщают сюда об отказах: 401 в любом из них — конец сессии. */
@injectable()
export class SessionStore {
  @observable status: SessionStatus = SESSION_STATUS.unknown
  /** Кто вошёл. */
  @observable login: string | null = null
  /** Сессия кончилась посреди работы, а не по просьбе владельца. */
  @observable isExpired = false
  @observable isSigningIn = false
  @observable.ref signInFailure: Failure | null = null
  @observable isSigningOut = false
  @observable.ref signOutFailure: Failure | null = null

  private readonly source: SessionSource
  private request: AbortController | null = null

  constructor(@inject(TOKENS.authApi) source: SessionSource) {
    this.source = source
    makeObservable(this)
  }

  @computed
  get isSignedIn(): boolean {
    return this.status === SESSION_STATUS.signedIn
  }

  /** Узнаёт у сервера, есть ли сессия. */
  @action
  async check(): Promise<void> {
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    this.status = SESSION_STATUS.unknown

    try {
      const { login } = await this.source.me(request.signal)
      if (request.signal.aborted) return
      this.enter(login)
    } catch (error) {
      if (request.signal.aborted) return
      const { reason } = toFailure(error)
      runInAction(() => {
        this.status = reason === 'unauthorized' ? SESSION_STATUS.signedOut : SESSION_STATUS.failed
      })
    }
  }

  @action
  async signIn(credentials: Credentials): Promise<void> {
    if (this.isSigningIn) return

    this.request?.abort()
    this.isSigningIn = true
    this.signInFailure = null
    try {
      const { login } = await this.source.login(credentials, new AbortController().signal)
      this.enter(login)
    } catch (error) {
      runInAction(() => {
        this.signInFailure = toFailure(error)
      })
    } finally {
      runInAction(() => {
        this.isSigningIn = false
      })
    }
  }

  /** Возвращает `false`, если выйти не получилось: сессия на сервере осталась. */
  @action
  async signOut(): Promise<boolean> {
    if (this.isSigningOut) return false

    this.isSigningOut = true
    this.signOutFailure = null
    try {
      await this.source.logout(new AbortController().signal)
      this.leave(false)
      return true
    } catch (error) {
      runInAction(() => {
        this.signOutFailure = toFailure(error)
      })
      return false
    } finally {
      runInAction(() => {
        this.isSigningOut = false
      })
    }
  }

  /** Бросает отказ сервера, если сессии уже нет: незачем отправлять большой файл, который всё равно не примут. */
  async confirm(signal: AbortSignal): Promise<void> {
    await this.source.me(signal)
  }

  /** Принимает отказ любого запроса панели и завершает сессию, если дело в ней. */
  notice({ reason }: Failure): void {
    if (reason === 'unauthorized' && this.isSignedIn) this.leave(true)
  }

  @action
  private enter(login: string): void {
    this.status = SESSION_STATUS.signedIn
    this.login = login
    this.isExpired = false
    this.signInFailure = null
    this.signOutFailure = null
  }

  @action
  private leave(isExpired: boolean): void {
    this.status = SESSION_STATUS.signedOut
    this.login = null
    this.isExpired = isExpired
  }
}
