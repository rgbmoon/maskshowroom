import { describe, expect, it, vi } from 'vitest'

import { FRAME_DELTA_MAX } from '#src/engine/constants'
import { Ticker } from '#src/engine/ticker'

/** Окно, кадры которого крутит тест. */
const createWindow = () => {
  let next: ((time: number) => void) | null = null
  const document = Object.assign(new EventTarget(), { hidden: false })

  return {
    document,
    requestAnimationFrame: (callback: (time: number) => void) => {
      next = callback
      return 1
    },
    cancelAnimationFrame: () => {
      next = null
    },
    /** Выдаёт кадр, если его ждут. */
    frame: (time = 0): boolean => {
      const callback = next
      next = null
      callback?.(time)
      return callback !== null
    },
    setHidden: (hidden: boolean) => {
      document.hidden = hidden
      document.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

const createTicker = () => {
  const window = createWindow()
  const ticker = new Ticker(window)
  const render = vi.fn()
  ticker.start(render)
  // Первый кадр тикер просит сам
  window.frame()
  render.mockClear()
  return { window, ticker, render }
}

describe('Ticker', () => {
  it('draws the first frame and then waits for changes', () => {
    const window = createWindow()
    const ticker = new Ticker(window)
    const render = vi.fn()

    ticker.start(render)

    expect(window.frame()).toBe(true)
    expect(render).toHaveBeenCalledTimes(1)
    expect(window.frame()).toBe(false)
  })

  it('merges the requests made before a frame', () => {
    const { window, ticker, render } = createTicker()

    ticker.invalidate()
    ticker.invalidate()
    window.frame()

    expect(render).toHaveBeenCalledTimes(1)
    expect(window.frame()).toBe(false)
  })

  it('runs frames while there is an animation and passes seconds to it', () => {
    const { window, ticker, render } = createTicker()
    const deltas: number[] = []
    const remove = ticker.add((delta) => {
      deltas.push(delta)
      // Просьбу о кадре выполняет текущий кадр: лишнего после остановки быть не должно
      ticker.invalidate()
    })

    window.frame(1000)
    window.frame(1016)
    window.frame(9000)
    expect(deltas).toEqual([0, 0.016, FRAME_DELTA_MAX])
    expect(render).toHaveBeenCalledTimes(3)

    remove()
    window.frame(9016)
    expect(deltas).toHaveLength(3)
    expect(window.frame()).toBe(false)
  })

  it('starts an animation from the previous frame when it has just been drawn', () => {
    const { window, ticker } = createTicker()
    ticker.invalidate()
    window.frame(1000)
    const deltas: number[] = []

    ticker.add((delta) => deltas.push(delta))
    window.frame(1016)

    expect(deltas).toEqual([0.016])
  })

  it('stands still on a hidden page and catches up when it is shown', () => {
    const { window, ticker, render } = createTicker()

    ticker.invalidate()
    window.setHidden(true)
    expect(window.frame()).toBe(false)
    ticker.invalidate()
    expect(window.frame()).toBe(false)

    window.setHidden(false)
    expect(window.frame()).toBe(true)
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('does not draw when the page is shown without changes', () => {
    const { window } = createTicker()

    window.setHidden(true)
    window.setHidden(false)

    expect(window.frame()).toBe(false)
  })

  it('stops for good', () => {
    const { window, ticker, render } = createTicker()
    ticker.add(() => {})

    ticker.stop()
    ticker.invalidate()
    window.setHidden(false)

    expect(window.frame()).toBe(false)
    expect(render).not.toHaveBeenCalled()
  })
})
