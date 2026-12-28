/** Токен DI: пул соединений `pg`. */
export const DB_POOL = Symbol('DB_POOL')

/** Токен DI: клиент Drizzle, `Database`. */
export const DATABASE = Symbol('DATABASE')

/** Сколько ждать соединения: своего нового или свободного из пула. */
export const CONNECTION_TIMEOUT_MS = 2000
