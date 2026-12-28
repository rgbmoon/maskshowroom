import { createHash } from 'node:crypto'

import type { NextFunction, Request, Response } from 'express'
import type { CookieOptions } from 'express-session'

import type { SessionIdentity } from './types'

/** Логины хранятся в нижнем регистре: так же приводится и введённый. */
export const normalizeLogin = (login: string): string => login.toLowerCase()

/** Отпечаток хэша пароля. У каждого хэша своя соль, поэтому отпечаток меняется при любой смене пароля. */
export const fingerprintOf = (passwordHash: string): string => createHash('sha256').update(passwordHash).digest('hex')

/** Совпадает ли сайт, с которого пришёл запрос, с адресом API. `Origin: null` и мусор — чужие. */
export const isSameOrigin = (origin: string | undefined, host: string | undefined): boolean =>
  origin !== undefined && URL.canParse(origin) && new URL(origin).host === host?.toLowerCase()

/** Атрибуты cookie сессии: одни и те же, когда её ставят и когда гасят. */
export const sessionCookieOptions = (secure: boolean) =>
  ({ httpOnly: true, sameSite: 'lax', path: '/', secure }) as const satisfies CookieOptions

/** Ответы входа и админ-панели не хранит ни браузер, ни прокси. */
export const noStore = (_request: Request, response: Response, next: NextFunction): void => {
  response.setHeader('Cache-Control', 'no-store')
  next()
}

/** Превращает метод сессии с колбэком в промис. */
const settle = (run: (callback: (error: unknown) => void) => void): Promise<void> =>
  new Promise((resolve, reject) => {
    run((error) => {
      if (!error) resolve()
      else reject(error instanceof Error ? error : new Error('Session store failed'))
    })
  })

/** Начинает сессию администратора под новым id: подброшенный до входа id бесполезен. */
export const startSession = async (request: Request, identity: SessionIdentity): Promise<void> => {
  await settle((callback) => request.session.regenerate(callback))
  Object.assign(request.session, identity)
  // Без явного сохранения ошибка базы пришла бы уже после ответа об успешном входе
  await settle((callback) => request.session.save(callback))
}

/** Удаляет сессию из базы. */
export const endSession = (request: Request): Promise<void> => settle((callback) => request.session.destroy(callback))
