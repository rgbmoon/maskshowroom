import { argon2id } from 'argon2'

export const SESSION_COOKIE_NAME = 'maskshowroom_session'

/** Срок сессии от входа. Запросы его не продлевают. */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** Попытки входа с одного адреса: успешные и нет. */
export const LOGIN_LIMIT = { limit: 10, ttl: 15 * 60 * 1000 }

/** Методы, которые ничего не меняют: `Origin` у них не проверяется. */
export const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS']

export const PASSWORD_MIN_LENGTH = 12

/** Второй профиль argon2id из RFC 9106: 64 МБ памяти, три прохода. */
export const PASSWORD_HASH_OPTIONS = { type: argon2id, memoryCost: 64 * 1024, timeCost: 3, parallelism: 4 } as const
