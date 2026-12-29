/** Дублёр асинхронного метода: ответы на вызовы тест выдаёт сам и в любом порядке. Отмену он нарочно не замечает. */
export const createDeferred = <Args extends unknown[], T>() => {
  const calls: { args: Args; resolve: (value: T) => void; reject: (error: Error) => void }[] = []
  const method = (...args: Args): Promise<T> =>
    new Promise((resolve, reject) => {
      calls.push({ args, resolve, reject })
    })
  return { calls, method }
}

/** Даёт отработать цепочкам промисов. */
export const settle = () => new Promise((resolve) => setImmediate(resolve))
