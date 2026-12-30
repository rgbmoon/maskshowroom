import type { Readable } from 'node:stream'

export interface StoredFile {
  /** Поток закрывает файл сам, когда его дочитали или уничтожили. */
  stream: Readable
  sizeBytes: number
}

/** Хранилище файлов по sha256 содержимого. Другое имя — ошибка вызова: до файловой системы оно не доходит. */
export interface ModelStorage {
  /** Сохраняет байты и возвращает их sha256. Повторное сохранение того же содержимого безопасно. */
  save: (bytes: Uint8Array) => Promise<string>
  /** Размер файла в байтах. Файла нет — `null`. */
  sizeOf: (sha256: string) => Promise<number | null>
  /** Открывает файл на чтение. Файла нет — `null`. */
  open: (sha256: string) => Promise<StoredFile | null>
  /** Удаляет файл. Отсутствие файла — не ошибка. */
  remove: (sha256: string) => Promise<void>
  /** Хэши файлов, записанных раньше `date`. Повторное сохранение обновляет время файла. */
  listOlderThan: (date: Date) => Promise<string[]>
  /** Удаляет остатки оборванных записей, начатых раньше `date`. */
  removeTemporary: (date: Date) => Promise<void>
}
