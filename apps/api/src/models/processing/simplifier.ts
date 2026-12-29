import { once } from 'node:events'
import { Worker } from 'node:worker_threads'

import type { SimplifiedMesh, SimplifyTask } from './types'

/** Поток, который упрощает сетки: счёт идёт секундами, и сервер в это время отвечал бы только на него. */
export interface Simplifier {
  /** Упрощает одну сетку. Следующую — только после ответа. */
  run: (task: SimplifyTask) => Promise<SimplifiedMesh>
  /** Завершает поток: вместе с ним освобождаются сотни мегабайт, которые модуль упрощения сам не отдаёт. */
  stop: () => Promise<unknown>
}

export const startSimplifier = async (): Promise<Simplifier> => {
  const { WORKER_NAME, WORKER_URL } = await import('./simplifier-worker')
  const worker = new Worker(new URL(WORKER_URL), { workerData: WORKER_NAME })

  return {
    run: async (task) => {
      // `once` отклоняет ожидание, если поток упал с ошибкой
      const answer = once(worker, 'message')
      // Копии свойств переезжают в поток, а положение вершин ещё принадлежит модели
      worker.postMessage(
        task,
        task.attributes.map(({ values }) => values.buffer)
      )
      const [result] = (await answer) as [SimplifiedMesh]

      return result
    },
    stop: () => worker.terminate(),
  }
}
