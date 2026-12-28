declare module 'express-session' {
  interface SessionData {
    /** Кто вошёл. Пока его нет, сессия пустая: она не сохраняется, и cookie не выдаётся. */
    adminId: string
  }
}

export interface AdminUser {
  id: string
  login: string
}

/** Запись базы вместе с хэшем: за пределы модуля не выходит. */
export interface AdminUserRow extends AdminUser {
  passwordHash: string
}

/** Вопросы команды создания администратора. */
export interface AdminPrompt {
  confirm: (question: string) => Promise<boolean>
  /** Ввод не отображается. */
  readPassword: (question: string) => Promise<string>
}

export type AdminCreationResult = 'created' | 'replaced' | 'cancelled'
