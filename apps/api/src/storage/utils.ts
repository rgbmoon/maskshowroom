import { open } from 'node:fs/promises'

/** Ошибка файловой системы «такого файла нет». */
export const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

/** Записывает новый файл и ждёт, пока данные дойдут до диска. Существующий файл не трогает. */
export const writeDurable = async (path: string, bytes: Uint8Array): Promise<void> => {
  const file = await open(path, 'wx')
  try {
    await file.writeFile(bytes)
    await file.sync()
  } finally {
    await file.close()
  }
}

/** Фиксирует на диске сам каталог: без этого переименование может пропасть при отключении питания. */
export const syncDirectory = async (path: string): Promise<void> => {
  const directory = await open(path, 'r')
  try {
    await directory.sync()
  } finally {
    await directory.close()
  }
}
