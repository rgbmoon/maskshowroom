import type { SessionData } from 'express-session'

import type { SessionUser } from '@maskshowroom/contracts/auth'

declare module 'express-session' {
  interface SessionData {
    /** Кто вошёл. Пока его нет, сессия пустая: она не сохраняется, и cookie не выдаётся. */
    adminId: string
    /** С каким паролем вошли, см. `fingerprintOf`. */
    passwordFingerprint: string
  }
}

/** Что сессия помнит о входе. */
export type SessionIdentity = Pick<SessionData, 'adminId' | 'passwordFingerprint'>

/** Запись базы вместе с хэшем: за пределы модуля не выходит. */
export interface AdminUserRow {
  id: string
  login: string
  passwordHash: string
}

/** Успешный вход: ответ клиенту и то, что запомнит сессия. */
export interface AuthenticatedAdmin {
  user: SessionUser
  identity: SessionIdentity
}

/** Вопросы команды создания администратора. */
export interface AdminPrompt {
  confirm: (question: string) => Promise<boolean>
  /** Ввод не отображается. */
  readPassword: (question: string) => Promise<string>
}

export type AdminCreationResult = 'created' | 'replaced' | 'cancelled'
