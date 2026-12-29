import { describe, expect, it } from 'vitest'

import { PHONES } from '#src/engine/constants'
import { Quality } from '#src/engine/quality'
import type { FrameReport, PhoneModel } from '#src/engine/types'
import { phoneFrameTime, qualitySteps } from '#src/engine/utils'

/** Треугольники лёгкой фигуры в маске: на экране и в тени. */
const [SCENE, SHADOW] = [93_000, 20_000]
const FRAME = 1000 / 60

/** Судья на ручных часах. */
const createClock = (pixelRatio = 2) => {
  const quality = new Quality(pixelRatio)
  let time = 0
  /** Выдаёт кадры такой длины, пока не пройдёт `seconds`; по умолчанию фигура движется сама. */
  const run = (seconds: number, duration: number, state: Partial<FrameReport> = {}) => {
    const end = time + seconds * 1000
    while (time < end) {
      time += duration
      quality.frame({ time, duration, fps: Infinity, isMoving: true, isHeld: false, ...state })
    }
  }
  return { quality, run, level: () => quality.step.level, seconds: () => time / 1000 }
}

/** Покой: фигура дышит и просит 30 кадров. */
const REST = { fps: 30, isMoving: false }

type Change = { at: number; from: number; to: number; isHeld: boolean }

/**
 * Телефон, который живёт как у посетителя: палец водит полторы секунды, потом три отдыхает, и первую из них фигура ещё
 * движется. `refresh` — экран, который показывает кадр только в такт.
 */
const createPhone = (cost: (quality: Quality, hasShadow: boolean, seconds: number) => number, refresh = 0) => {
  const quality = new Quality(2)
  const changes: Change[] = []
  let [time, frames] = [0, 0]
  const next = (isIdle: boolean) => {
    frames += 1
    const spent = cost(quality, frames % quality.step.shadowEvery === 0, time / 1000)
    const wanted = Math.max(spent, isIdle ? 2 * FRAME : FRAME)
    return refresh === 0 ? wanted : Math.ceil(wanted / refresh - 1e-6) * refresh
  }
  quality.tune(
    () => {
      frames += 1
      return cost(quality, frames % quality.step.shadowEvery === 0, 0)
    },
    () => time
  )
  const entry = quality.step.level

  const run = (seconds: number) => {
    const end = time + seconds * 1000
    let held: number[] = []
    while (time < end) {
      const phase = time % 4500
      const isHeld = phase < 1500
      const isMoving = phase < 2500
      const isCapped = !isHeld && quality.step.fps < 60
      const duration = next(!isMoving || isCapped)
      time += duration
      if (isHeld) held = [...held, duration]
      const from = quality.step.level
      quality.frame({ time, duration, fps: !isMoving || isCapped ? 30 : Infinity, isMoving, isHeld })
      if (quality.step.level !== from) changes.push({ at: time / 1000, from, to: quality.step.level, isHeld })
    }
    return Math.round(1000 / (held.reduce((sum, duration) => sum + duration, 0) / held.length))
  }
  return { quality, entry, changes, run }
}

const modelOf =
  (phone: PhoneModel) =>
  ({ step }: Quality, hasShadow: boolean, seconds: number): number =>
    phoneFrameTime(
      phone,
      {
        pixelRatio: step.pixelRatio,
        shadowShare: hasShadow ? step.shadowShare : 0,
        triangles: SCENE + (hasShadow ? SHADOW : 0),
      },
      seconds
    )

describe('the quality ladder', () => {
  it('skips the steps that change nothing on this screen', () => {
    const levels = (pixelRatio: number) => qualitySteps(pixelRatio).map(({ level }) => level)

    expect(levels(3)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(levels(1.25)).toEqual([0, 2, 4, 5, 6, 7])
    expect(levels(1)).toEqual([0, 2, 5, 6, 7])
    expect(qualitySteps(3)[0].pixelRatio).toBe(2)
  })

  it('stays on the same step when the window moves to another screen', () => {
    const { quality, level } = createClock(2)
    quality.stand(4)

    quality.setPixelRatio(1)
    expect(level()).toBe(2)
    expect(quality.step.pixelRatio).toBe(1)

    quality.stand(6)
    quality.setPixelRatio(2)
    expect(level()).toBe(6)
  })
})

describe('the way down', () => {
  it('goes one step at a time, and two when frames are very long', () => {
    const slow = createClock()
    slow.run(0.7, 30)
    expect(slow.level()).toBe(1)
    slow.run(0.7, 30)
    expect(slow.level()).toBe(2)

    const crawling = createClock()
    crawling.run(1, 60)
    expect(crawling.level()).toBe(2)
  })

  it('needs more than half of the frames to be slow', () => {
    const { quality, level, run } = createClock()
    for (let i = 0; i < 300; i++) run(0.001, i % 2 === 0 ? 40 : 10)
    expect(level()).toBe(0)
    for (let i = 0; i < 90; i++) run(0.001, i % 3 === 0 ? 10 : 30)
    expect(quality.step.level).toBeGreaterThan(0)
  })

  it('does not count the first frames after a change: they pay for the new buffers', () => {
    const { level, run } = createClock()
    while (level() === 0) run(0.001, 30)

    run(0.4, 100)
    run(0.12, 30)
    run(5, FRAME)

    expect(level()).toBe(1)
  })

  it('forgives a hang of the page but not a phone that always draws like that', () => {
    const hanging = createClock()
    for (let i = 0; i < 20; i++) {
      hanging.run(0.5, FRAME)
      hanging.quality.interrupt()
      for (let frames = 0; frames < 4; frames++) hanging.run(0.001, FRAME)
      hanging.run(0.001, 2000)
    }
    expect(hanging.level()).toBe(0)

    const crawling = createClock()
    crawling.run(6, 400)
    expect(crawling.level()).toBe(2)
  })

  it('expects no more than the step promises: 30 frames a second are fine where the cap is 30', () => {
    const { quality, level, run } = createClock()
    run(10, 33, REST)
    expect(level()).toBe(0)

    quality.stand(6)
    run(30, 34, { isHeld: true })
    run(0.1, 34, { fps: 30 })
    expect(level()).toBe(6)
    run(3, 50)
    expect(level()).toBe(7)
    run(30, 100)
    expect(level()).toBe(7)
  })

  it('does not let a break between frames count as slowness', () => {
    const { quality, level, run } = createClock()
    for (let i = 0; i < 100; i++) {
      quality.interrupt()
      run(0.1, 30)
    }
    expect(level()).toBe(0)
  })
})

describe('the moment of a change', () => {
  it('waits for the finger to go, then takes the first moving frame', () => {
    const { level, run } = createClock()
    run(10, 40, { isHeld: true })
    expect(level()).toBe(0)

    run(0.001, 40)

    expect(level()).toBe(1)
  })

  it('does not wait when frames take more than 50 ms', () => {
    const { level, run } = createClock()

    run(1, 60, { isHeld: true })

    expect(level()).toBe(2)
  })

  it('comes three seconds later when nothing moves, however often the slowness is confirmed', () => {
    const { level, run } = createClock()
    run(3.3, 60, REST)
    expect(level()).toBe(0)

    run(1, 60, REST)

    expect(level()).toBe(1)
  })

  it('is called off when the frames get faster before it', () => {
    const { level, run } = createClock()
    run(2, 40, { isHeld: true })
    run(1, FRAME, { isHeld: true })

    run(3, FRAME)

    expect(level()).toBe(0)
  })
})

describe('the way up', () => {
  it('takes 20 seconds of fast frames and never happens under a finger', () => {
    const { quality, level, run } = createClock()
    quality.stand(3)
    run(19.9, FRAME)
    expect(level()).toBe(3)
    run(5, FRAME, { isHeld: true })
    expect(level()).toBe(3)

    run(0.05, FRAME)

    expect(level()).toBe(2)
  })

  it('does not judge by the frames of the idle: 30 a second say nothing about 60', () => {
    const { quality, level, run } = createClock()
    quality.stand(3)

    run(120, 33, REST)

    expect(level()).toBe(3)
  })

  it('does not come with even a few slow frames', () => {
    const { quality, level, run } = createClock()
    quality.stand(3)
    for (let i = 0; i < 100; i++) {
      run(0.4, FRAME)
      run(0.001, 30)
    }
    expect(level()).toBe(3)
  })

  it('puts the next attempt off twice as far each time it fails', () => {
    const { changes, run } = createPhone(({ step }) => (step.level === 0 ? 30 : 12))

    run(600)

    const climbs = changes.filter(({ from, to }) => to < from).map(({ at }) => at)
    const pauses = climbs.slice(1).map((at, i) => at - climbs[i])
    expect(climbs).toHaveLength(4)
    for (const [i, pause] of [40, 80, 160].entries()) {
      expect(pauses[i]).toBeGreaterThan(pause)
      expect(pauses[i]).toBeLessThan(pause * 1.25)
    }
  })
})

describe('phones of the design', () => {
  it('leaves an average phone alone', () => {
    const { entry, changes, run } = createPhone(modelOf(PHONES.mid))

    expect(entry).toBe(0)
    expect(run(50)).toBe(60)
    expect(changes).toEqual([])
  })

  it('puts a slow phone on step 2 before the first frame, and it stays there', () => {
    const { entry, changes, run } = createPhone(modelOf(PHONES.weak))

    expect(entry).toBe(2)
    expect(run(19)).toBeGreaterThan(45)
    expect(changes).toEqual([])
    // Кадр на грани: телефон изредка пробует ступень выше и сразу возвращается
    run(581)
    expect(changes.length).toBeLessThanOrEqual(8)
    expect(changes.every(({ from, to }) => Math.min(from, to) === 1 && Math.max(from, to) === 2)).toBe(true)
  })

  it('goes down with a phone that gets hot, never in the middle of a gesture', () => {
    const { quality, entry, changes, run } = createPhone(modelOf(PHONES.hot))
    expect(entry).toBe(2)

    run(50)

    expect(quality.step.level).toBeGreaterThanOrEqual(6)
    const descents = changes.filter(({ from, to }) => to > from)
    expect(descents.length).toBeGreaterThanOrEqual(4)
    expect(descents.every(({ at, isHeld }) => at > 20 && !isHeld)).toBe(true)
  })

  it('finds the step where a slow phone fits into the beat of a 60 Hz screen', () => {
    const { quality, entry, run } = createPhone(modelOf(PHONES.weak), FRAME)
    expect(entry).toBe(2)

    run(60)

    expect(quality.step.level).toBeGreaterThanOrEqual(5)
  })

  it('goes back to the top after 15 seconds of trouble, step by step', () => {
    const { quality, changes, run } = createPhone((_, _hasShadow, seconds) => (seconds > 10 && seconds < 25 ? 40 : 10))
    run(26)
    expect(quality.step.level).toBeGreaterThanOrEqual(5)

    run(240)

    expect(quality.step.level).toBe(0)
    expect(changes.filter(({ from, to }) => to < from).every(({ from, to }) => from - to === 1)).toBe(true)
    expect(changes.at(-1)!.at).toBeLessThan(220)
  })
})

describe('the entry', () => {
  /** Проба, где кадр на каждой ступени длится столько, сколько сказано. */
  const tune = (durations: (level: number, frame: number) => number, pixelRatio = 2) => {
    const quality = new Quality(pixelRatio)
    let [frames, spent] = [0, 0]
    quality.tune(
      () => {
        frames += 1
        const duration = durations(quality.step.level, frames)
        spent += duration
        return duration
      },
      () => spent
    )
    return { level: quality.step.level, frames, spent }
  }

  it('costs a fast computer five frames', () => {
    expect(tune(() => 4)).toEqual({ level: 0, frames: 5, spent: 20 })
  })

  it('does not judge by the frames that compile and upload', () => {
    expect(tune((_, frame) => (frame <= 2 ? 300 : 5)).level).toBe(0)
  })

  it('goes down until the frames fit', () => {
    expect(tune((level) => (level < 3 ? 40 : 12)).level).toBe(3)
    expect(tune((level) => (level < 3 ? 40 : 12), 1).level).toBe(5)
  })

  it('takes no more than 0.9 seconds after the first frame and never reaches the capped steps', () => {
    const slow = tune(() => 35)
    expect(slow.level).toBeGreaterThanOrEqual(3)
    expect(slow.spent).toBeLessThan(35 + 900 + 35)

    // Отрисовка процессором: одного кадра после первого уже достаточно
    expect(tune(() => 1000)).toMatchObject({ level: 2, frames: 3 })
    expect(tune(() => 24).level).toBeLessThanOrEqual(5)
  })
})
