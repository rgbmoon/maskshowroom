import { action, observable } from 'mobx'
import { expect, it, vi } from 'vitest'

import { LiveController } from '#src/engine/live-controller'

class TestController extends LiveController {
  constructor(read: () => number, effect: (value: number) => void) {
    super()
    this.watch(read, effect)
  }
}

it('watches from the start until it is destroyed', () => {
  const box = observable.box(1)
  const set = action((value: number) => box.set(value))
  const effect = vi.fn()
  const controller = new TestController(() => box.get(), effect)
  expect(effect.mock.calls).toEqual([[1]])

  set(2)
  expect(effect.mock.calls).toEqual([[1], [2]])

  controller.destroy()
  set(3)
  expect(effect).toHaveBeenCalledTimes(2)
})
