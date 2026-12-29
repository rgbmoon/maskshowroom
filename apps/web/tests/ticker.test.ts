import { describe, expect, it, vi } from 'vitest'

import { FRAME_DELTA_MAX } from '#src/engine/constants'
import { Ticker } from '#src/engine/ticker'
import type { FrameInfo } from '#src/engine/types'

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

  it('gives rare frames to an animation that asks for them, on time and with the whole gap', () => {
    const { window, ticker, render } = createTicker()
    const deltas: number[] = []
    ticker.add((delta) => deltas.push(delta), { fps: 30 })

    // Экран на 60 Гц, и кадры приходят чуть неровно
    for (let i = 0; i <= 60; i++) window.frame(1000 + (i * 1000) / 60 + (i % 3) - 1)

    expect(render).toHaveBeenCalledTimes(31)
    expect(deltas.slice(1).reduce((sum, delta) => sum + delta, 0)).toBeCloseTo(1, 2)
  })

  it('follows the most demanding animation and draws a requested frame at once', () => {
    const { window, ticker, render } = createTicker()
    const [rare, usual] = [vi.fn(), vi.fn()]
    ticker.add(rare, { fps: 30 })
    window.frame(1000)
    window.frame(1010)
    expect(render).toHaveBeenCalledTimes(1)

    ticker.invalidate()
    window.frame(1020)
    expect(rare).toHaveBeenLastCalledWith(0.02)

    const remove = ticker.add(usual)
    for (const time of [1025, 1030, 1035]) window.frame(time)
    expect(render).toHaveBeenCalledTimes(5)
    remove()
    window.frame(1040)
    expect(render).toHaveBeenCalledTimes(5)

    // Та же функция не шагает дважды, меняется только частота
    ticker.add(rare)
    rare.mockClear()
    window.frame(1045)
    expect(rare).toHaveBeenCalledOnce()
  })

  it('lets an animation take a longer step after a hang', () => {
    const { window, ticker } = createTicker()
    const [usual, patient] = [vi.fn(), vi.fn()]
    ticker.add(usual)
    ticker.add(patient, { deltaMax: 0.4 })
    window.frame(1000)

    window.frame(1300)

    expect(usual).toHaveBeenLastCalledWith(FRAME_DELTA_MAX)
    expect(patient).toHaveBeenLastCalledWith(0.3)
  })

  it('steps the last animation after the others, in whatever order they came', () => {
    const { window, ticker } = createTicker()
    const order: string[] = []
    ticker.add(() => order.push('body'), { isLast: true })
    ticker.add(() => order.push('camera'))

    window.frame(1000)

    expect(order).toEqual(['camera', 'body'])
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

  it('tells the renderer what kind of a frame it is', () => {
    const { window, ticker, render } = createTicker()
    const last = () => render.mock.lastCall![0] as FrameInfo
    ticker.renew()
    window.frame(1000)
    expect(last()).toMatchObject({ isConsecutive: false, isMoving: false, hasNext: false, isRenewed: true })

    const stopIdle = ticker.add(() => {}, { fps: 30 })
    window.frame(1100)
    expect(last()).toMatchObject({ isConsecutive: false, hasNext: true, isRenewed: false })
    window.frame(1133)
    expect(last()).toMatchObject({ isConsecutive: true, fps: 30, isMoving: false })

    // Движение началось посреди промежутка: он всё ещё мог длиться столько, сколько в покое
    const stopMoving = ticker.add(() => {})
    window.frame(1166)
    expect(last()).toMatchObject({ fps: 30, isMoving: true })
    window.frame(1183)
    expect(last()).toMatchObject({ fps: Infinity, isMoving: true })

    stopIdle()
    stopMoving()
    window.frame(1200)
    expect(last()).toMatchObject({ isConsecutive: true, hasNext: false })
  })

  it('obeys the common cap, except for a requested frame, and lifts it on the way', () => {
    const { window, ticker, render } = createTicker()
    let cap = 30
    ticker.setLimits({ fps: () => cap, isIdleAllowed: false })
    expect(ticker.isIdleAllowed).toBe(false)
    ticker.add(() => {})

    for (let i = 0; i <= 60; i++) window.frame(1000 + (i * 1000) / 60)
    expect(render).toHaveBeenCalledTimes(31)

    ticker.invalidate()
    window.frame(2016)
    expect(render).toHaveBeenCalledTimes(32)

    cap = Infinity
    for (let i = 1; i <= 60; i++) window.frame(2016 + (i * 1000) / 60)
    expect(render).toHaveBeenCalledTimes(92)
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
