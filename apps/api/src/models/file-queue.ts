import { Injectable } from '@nestjs/common'

/**
 * Очередь действий, которые меняют и файл, и запись о нём: без неё уборка могла бы удалить файл между его сохранением
 * и записью в базу. Очередь живёт в памяти процесса, поэтому API работает в одном экземпляре.
 */
@Injectable()
export class FileQueue {
  private tail: Promise<unknown> = Promise.resolve()

  /** Выполняет действие после всех прежних. Ошибку получает только тот, кто его поставил. */
  run<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work)
    this.tail = result.catch(() => undefined)

    return result
  }
}
