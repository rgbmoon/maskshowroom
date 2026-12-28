import { injectable } from 'inversify'
import { reaction } from 'mobx'

/** База контроллера: владеет подписками на сторы и снимает их при `destroy`. */
@injectable()
export abstract class LiveController {
  private readonly disposers: (() => void)[] = []

  /** Снимает все подписки. Наследник освобождает здесь и своё. */
  destroy(): void {
    for (const dispose of this.disposers.splice(0)) dispose()
  }

  /** Вызывает `effect` сразу и при каждом изменении `expression`. */
  protected watch<T>(expression: () => T, effect: (value: T) => void): void {
    this.disposers.push(reaction(expression, (value) => effect(value), { fireImmediately: true }))
  }
}
