import { describe, expect, it } from 'vitest'

import { StageQuality } from '#src/engine/stage-quality'
import { Ticker } from '#src/engine/ticker'
import type { QualityRehearsal } from '#src/engine/types'

/** Сцена, где время идёт только от рисования: кадр занимает `cost` мс, а экран показывает 60 кадров в секунду. */
const setup = ({ cost = 5, rehearsal = null }: { cost?: number; rehearsal?: QualityRehearsal | null } = {}) => {
  const clock = { time: 1000 }
  let next: ((time: number) => void) | null = null
  const window = {
    performance: { now: () => clock.time },
    document: Object.assign(new EventTarget(), { hidden: false }),
    requestAnimationFrame: (callback: (time: number) => void) => {
      next = callback
      return 1
    },
    cancelAnimationFrame: () => {
      next = null
    },
  }
  const phone = { cost }
  const [gestures, loader] = [{ isHeld: false }, { isLoading: false }]
  const [draws, ratios, shares]: [boolean[], number[], number[]] = [[], [], []]
  const ticker = new Ticker(window)
  const quality = new StageQuality(
    ticker,
    gestures,
    { setShadowShare: (share) => shares.push(share) },
    loader,
    window,
    rehearsal
  )
  quality.start({
    setPixelRatio: (ratio) => ratios.push(ratio),
    draw: (hasFreshShadow) => {
      draws.push(hasFreshShadow)
      clock.time += phone.cost
    },
    finish: () => {},
    triangles: 100_000,
  })
  ticker.start((frame) => quality.render(frame))
  quality.resize(2)

  let startedAt = clock.time
  const frame = (pause = 1000 / 60): boolean => {
    const callback = next
    next = null
    clock.time = Math.max(clock.time, startedAt + pause)
    startedAt = clock.time
    callback?.(clock.time)
    return callback !== null
  }
  const run = (seconds: number) => {
    const end = clock.time + seconds * 1000
    while (clock.time < end) frame()
  }
  /** Маска показалась первый раз, и фигура движется. */
  const show = () => {
    ticker.renew()
    return ticker.add(() => {})
  }
  return { clock, window, phone, gestures, loader, ticker, quality, draws, ratios, shares, frame, run, show }
}

describe('StageQuality', () => {
  it('finds the step before the first frame with a mask is on the screen, and only once', () => {
    const { phone, ticker, draws, ratios, shares, frame } = setup({ cost: 5 })
    frame()
    expect(ratios.at(-1)).toBe(2)

    phone.cost = 30
    draws.length = 0
    ticker.renew()
    frame()

    // Всё это — один кадр браузера, и последним в нём нарисовано то, что увидит посетитель
    expect(draws.length).toBeGreaterThan(6)
    expect([ratios.at(-1), shares.at(-1)]).toEqual([1, 0.5])

    draws.length = 0
    ticker.renew()
    frame()
    expect(draws).toHaveLength(1)
  })

  it('goes down when the scene gets slow, and the canvas is drawn in the same frame', () => {
    const { phone, draws, ratios, run, show } = setup()
    show()
    run(1)
    expect(ratios.at(-1)).toBe(2)

    phone.cost = 30
    run(1)

    expect(ratios.at(-1)).toBe(1.5)
    expect(draws.at(-1)).toBe(true)
  })

  it.each([
    { name: 'a model is loading', act: ({ loader }: ReturnType<typeof setup>) => void (loader.isLoading = true) },
    {
      name: 'pictures are being taken',
      act: ({ quality }: ReturnType<typeof setup>) => void quality.whileShooting(() => new Promise(() => {})),
    },
  ])('does not judge while $name', ({ act }) => {
    const stage = setup()
    stage.show()
    stage.run(0.5)
    stage.phone.cost = 40

    act(stage)
    stage.run(10)

    expect(stage.ratios.at(-1)).toBe(2)
  })

  it.each([
    { name: 'a new size', act: ({ quality }: ReturnType<typeof setup>) => quality.resize(2) },
    { name: 'a new mask', act: ({ ticker }: ReturnType<typeof setup>) => ticker.renew() },
    {
      name: 'a finished picture',
      act: ({ clock, quality }: ReturnType<typeof setup>) =>
        void quality.whileShooting(async () => void (clock.time += 200)),
    },
    {
      name: 'a hidden page',
      act: ({ window, clock }: ReturnType<typeof setup>) => {
        for (const hidden of [true, false]) {
          window.document.hidden = hidden
          window.document.dispatchEvent(new Event('visibilitychange'))
          clock.time += 5000
        }
      },
    },
  ])('forgives the slow frames around $name', async ({ act }) => {
    const stage = setup()
    stage.show()
    stage.run(0.5)

    for (let i = 0; i < 40; i++) {
      act(stage)
      await Promise.resolve()
      stage.phone.cost = 60
      for (let frames = 0; frames < 4; frames++) stage.frame()
      stage.phone.cost = 5
      for (let frames = 0; frames < 5; frames++) stage.frame()
    }

    expect(stage.ratios.at(-1)).toBe(2)
  })

  it('does not take the pauses between requested frames for slowness', () => {
    const { ticker, ratios, frame } = setup()

    for (let i = 0; i < 100; i++) {
      ticker.invalidate()
      frame(100)
    }

    expect(ratios.at(-1)).toBe(2)
  })

  it('draws the shadow every other frame on the low steps, and always in the last one', () => {
    const { ticker, draws, frame, show } = setup({ cost: 24 })
    const stop = show()
    // Лестница проходит до ступени с тенью через кадр ещё при входе
    frame()
    draws.length = 0
    for (let i = 0; i < 6; i++) frame()
    expect(draws.slice(1)).toEqual(draws.slice(0, -1).map((isFresh) => !isFresh))

    // Последним должен оказаться кадр, в котором тень осталась бы прежней
    if (draws.at(-1) === false) frame()
    const remove = ticker.add(() => {
      remove()
      stop()
    })
    frame()
    expect(draws.at(-1)).toBe(true)
    expect(frame()).toBe(false)
  })

  it('draws a fresh shadow after a picture: its own is still in the shadow map', async () => {
    const { quality, draws, frame, show } = setup({ cost: 24 })
    show()
    frame()
    frame()
    if (draws.at(-1) === false) frame()
    expect(draws.at(-1)).toBe(true)

    await quality.whileShooting(async () => {})
    frame()

    expect(draws.at(-1)).toBe(true)
  })

  it('caps the frames and stops the idle at the bottom, but never under a finger', () => {
    const { clock, phone, gestures, ticker, draws, frame, run, show } = setup({ cost: 60 })
    show()
    frame()
    run(20)
    expect(ticker.isIdleAllowed).toBe(false)

    phone.cost = 5
    const rate = () => {
      const [from, before] = [clock.time, draws.length]
      run(1)
      return Math.round(((draws.length - before) * 1000) / (clock.time - from))
    }
    expect(Math.abs(rate() - 30)).toBeLessThanOrEqual(1)
    gestures.isHeld = true
    expect(Math.abs(rate() - 60)).toBeLessThanOrEqual(1)
  })

  it('stays on the step pinned for a rehearsal', () => {
    const rehearsal = { level: 4, holdFrame: () => {}, report: () => {} }
    const { ratios, shares, run, show } = setup({ cost: 60, rehearsal })
    show()

    run(5)

    expect([ratios, shares]).toEqual([[1], [0.5]])
  })
})
