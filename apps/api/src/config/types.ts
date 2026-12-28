/** Проверенное окружение приложения. */
export interface AppConfig {
  databaseUrl: string
  port: number
  /** Подписывает cookie сессии. */
  sessionSecret: string
  /** Cookie только по HTTPS. Выключается лишь в локальной разработке. */
  cookieSecure: boolean
  /** Каталог для файлов моделей и миниатюр. */
  storageDir: string
}
