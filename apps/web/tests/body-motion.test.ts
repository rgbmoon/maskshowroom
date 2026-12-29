import { describe, expect, it } from 'vitest'

import { BodyMotion } from '#src/controllers/body-motion'
import { IDLE, JOINT_LIMIT, NECK_LIMIT } from '#src/controllers/constants'
import type { StageView } from '#src/controllers/types'
import type { StagePointer } from '#src/engine/types'
import { STILL_BODY } from '#src/views/constants'
import type { BodyOffsets } from '#src/views/types'

const DEGREE = Math.PI / 180
const FACE = { x: 700, y: 300 }

const isStill = (offsets: BodyOffsets) => Object.values(offsets).every((value) => value === 0)

/** Тело, которому тест сам двигает стопы и время. */
const createBody = ({ rate = 60, turn = 0 } = {}) => {
  const body = new BodyMotion()
  body.reset(turn)
  const view = { turn, zoom: 0, face: FACE, height: 900 }
  const pointer: StagePointer = { point: null, isTouch: false, isHeld: false }
  const state = { view: view as StageView, pointer }

  /** Шагает `seconds` и возвращает углы и сдвиги каждого кадра. */
  const run = (seconds: number, each: (time: number) => void = () => {}): BodyOffsets[] =>
    Array.from({ length: Math.round(seconds * rate) }, (_, i) => {
      each((i + 1) / rate)
      body.step(1 / rate, state.view, state.pointer)
      return body.offsets
    })
  const turnTo = (angle: number) => (state.view = { ...state.view, turn: angle })
  /** Поворачивает стопы с такой скоростью, рад/с. */
  const spin = (speed: number, seconds: number) => {
    const from = state.view.turn
    return run(seconds, (time) => {
      turnTo(from + speed * time)
      body.touch()
    })
  }
  const lookAt = (x: number, y: number, isTouch = false) =>
    (state.pointer = { ...state.pointer, point: { x, y }, isTouch })
  return { body, state, run, spin, turnTo, lookAt }
}

const last = (frames: BodyOffsets[]) => frames[frames.length - 1]
const largest = (frames: BodyOffsets[], of: (offsets: BodyOffsets) => number) =>
  Math.max(...frames.map((offsets) => Math.abs(of(offsets))))

describe('the wave', () => {
  it('leaves the head with the feet and starts it a little ahead in the first frame', () => {
    const { spin } = createBody()

    const [first] = spin(4, 1 / 60)

    expect(first.head).toBeGreaterThan(0)
    expect(first.chest).toBeLessThan(0)
  })

  it('reaches the parts one after another: hips, chest, arms, forearms, and the belt settles last', () => {
    const { run, turnTo } = createBody()
    const turnAt = (time: number) => Math.min(1, time / 0.1)
    const frames = run(2, (time) => turnTo(turnAt(time)))

    /** На каком кадре часть прошла половину пути; угол — от мира, а не от стоп. */
    const arrival = (lag: (offsets: BodyOffsets) => number) =>
      frames.findIndex((offsets, i) => turnAt((i + 1) / 60) + lag(offsets) > 0.5)
    const hips = arrival((offsets) => offsets.hips)
    const chest = arrival((offsets) => offsets.chest)
    const arm = arrival(({ chest, armL }) => chest + armL)
    const fore = arrival(({ chest, armL, foreL }) => chest + armL + foreL)
    expect(chest).toBeGreaterThan(hips)
    // Рука идёт за грудью, а не сама за стопами: иначе она пришла бы на кадр позже груди
    expect(arm).toBeGreaterThanOrEqual(chest + 3)
    expect(fore).toBeGreaterThanOrEqual(arm + 3)

    const settling = (of: (offsets: BodyOffsets) => number) =>
      frames.findLastIndex((offsets) => Math.abs(of(offsets)) > DEGREE)
    expect(settling(({ tipX }) => tipX)).toBeGreaterThan(settling(({ chest, armL, foreL }) => chest + armL + foreL))
  })

  it('leans, sits lower and lifts both heels, the rear one higher, already on a slow turn', () => {
    const slow = last(createBody().spin(0.6, 1))
    expect(slow.heel).toBeGreaterThan(0.1)
    expect(slow.heelF).toBeCloseTo(slow.heel / 2, 9)

    const [right, left] = [last(createBody().spin(3, 1)), last(createBody().spin(-3, 1))]
    expect(right.drop).toBeGreaterThan(0.015)
    expect(right.shift).toBeLessThan(-0.02)
    expect(right.heel).toBeGreaterThan(slow.heel)
    // В другую сторону — зеркально, а подсед и пятки те же
    for (const name of ['shift', 'roll', 'chest', 'clothX', 'sleeve'] as const) {
      expect(left[name]).toBeCloseTo(-right[name], 6)
    }
    for (const name of ['drop', 'heel', 'flare', 'lean'] as const) expect(left[name]).toBeCloseTo(right[name], 6)
  })

  it('never bends a joint or the neck past the limit, whatever the finger does', () => {
    const { body, run, turnTo, lookAt } = createBody()
    lookAt(FACE.x + 5000, FACE.y)
    let angle = 0

    const frames = run(3, (time) => {
      turnTo((angle += Math.sin(time * 9) * 0.8))
      body.touch()
    })

    expect(largest(frames, ({ hips }) => hips)).toBeLessThanOrEqual(JOINT_LIMIT.hips)
    expect(largest(frames, ({ hips, chest }) => chest - hips)).toBeLessThanOrEqual(JOINT_LIMIT.chest)
    expect(largest(frames, ({ armL }) => armL)).toBeLessThanOrEqual(JOINT_LIMIT.arm)
    const neck = largest(frames, ({ chest, head }) => head - chest)
    expect(neck).toBeLessThanOrEqual(NECK_LIMIT + 1e-9)
    expect(neck).toBeGreaterThan(NECK_LIMIT - 0.01)
  })

  it.each([30, 15])('moves the same at %i frames per second as at 60', (rate) => {
    const play = (each: number) => {
      const { body, state, run, turnTo, lookAt } = createBody({ rate: each })
      lookAt(FACE.x + 300, FACE.y - 100)
      state.pointer = { ...state.pointer, isHeld: true }
      return run(3, (time) => {
        if (time <= 0.8) {
          turnTo(Math.min(time, 0.4) * 4.5)
          body.touch()
        }
      })
    }
    const [usual, rare] = [play(60), play(rate)]
    const step = 60 / rate

    for (const [name, limit] of [
      ['hips', 1],
      ['chest', 1],
      ['armL', 1],
      ['foreL', 1],
      ['clothX', 1],
      ['tipX', 1.5],
      ['head', 2],
    ] as const) {
      const gap = Math.max(...rare.map((offsets, i) => Math.abs(offsets[name] - usual[(i + 1) * step - 1][name])))
      expect(gap / DEGREE, name).toBeLessThan(limit)
      expect(last(rare)[name], name).toBeCloseTo(last(usual)[name], 3)
    }
  })

  it('stays where the finger is after a hang and only then settles without a jerk', () => {
    const { body, state, spin, run, turnTo } = createBody()
    spin(3, 0.2)
    const before = body.offsets

    turnTo(state.view.turn + 0.9)
    body.step(0.3, state.view, state.pointer)
    const after = body.offsets
    // Грудь прошла свои 0,3 секунды вместе с пальцем, а не осталась позади
    expect(Math.abs(after.chest)).toBeLessThan(Math.abs(before.chest) + 5 * DEGREE)

    const frames = [after, ...run(1)]
    const steps = frames.slice(1).map((offsets, i) => Math.abs(offsets.chest - frames[i].chest))
    expect(Math.max(...steps)).toBeLessThan(3 * DEGREE)
  })

  it('comes back to the stance', () => {
    const { body, spin, run } = createBody()
    spin(4, 0.5)
    expect(body.isMoving).toBe(true)

    run(3.2, () => body.touch())

    expect(body.isMoving).toBe(false)
    for (const [name, value] of Object.entries(body.offsets)) {
      expect(value, name).toBeCloseTo(STILL_BODY[name as keyof BodyOffsets], 2)
    }
  })
})

describe('the idle', () => {
  it('starts after a pause and grows slowly', () => {
    const { run } = createBody()

    const paused = run(IDLE.pause)
    expect(paused.every(isStill)).toBe(true)

    const breath = (frames: BodyOffsets[]) => largest(frames, (offsets) => offsets.breath)
    const starting = breath(run(0.3))
    expect(starting).toBeGreaterThan(0)
    expect(starting).toBeLessThan(0.1)
    expect(breath(run(8))).toBeGreaterThan(0.95)
  })

  it('turns the body, shifts the weight and makes the small moves in turn, with the feet on the floor', () => {
    const { run } = createBody()
    const frames = run(30)

    expect(largest(frames, ({ chest }) => chest) / DEGREE).toBeGreaterThan(5)
    expect(largest(frames, ({ chest }) => chest) / DEGREE).toBeLessThan(8)
    expect(largest(frames, ({ head }) => head)).toBeGreaterThan(largest(frames, ({ hips }) => hips))
    expect(largest(frames, ({ shift }) => shift)).toBeGreaterThan(0.012)
    expect(largest(frames, ({ heel, heelF }) => heel + heelF)).toBe(0)

    const first = (of: (offsets: BodyOffsets) => number) => frames.findIndex((offsets) => Math.abs(of(offsets)) > 0.02)
    expect(first(({ fistR }) => fistR)).toBeGreaterThan(0)
    expect(first(({ shrugL }) => shrugL)).toBeGreaterThan(first(({ fistR }) => fistR))
    expect(first(({ tilt }) => tilt)).toBeGreaterThan(first(({ shrugL }) => shrugL))
  })

  it('goes out in a quarter of a second after an action', () => {
    const { body, run } = createBody()
    run(8)
    expect(Math.abs(body.offsets.chest)).toBeGreaterThan(0.01)

    body.touch()
    run(0.26)

    for (const [name, value] of Object.entries(body.offsets)) expect(value, name).toBeCloseTo(0, 9)
  })

  it('does not start under a finger that stays', () => {
    const { state, run } = createBody()
    state.pointer = { ...state.pointer, isHeld: true }

    expect(largest(run(10), ({ breath }) => breath)).toBe(0)
  })

  it('falls asleep smoothly and wakes up from an action or a cursor', () => {
    const { body, run } = createBody()
    run(IDLE.sleep - 0.1)
    expect(body.isAsleep).toBe(false)

    const falling = run(2.2)
    const steps = falling.slice(1).map((offsets, i) => Math.abs(offsets.chest - falling[i].chest))
    expect(Math.max(...steps) / DEGREE).toBeLessThan(0.3)
    expect(body.isAsleep).toBe(true)
    expect(largest(run(5), ({ breath }) => breath)).toBe(0)

    body.wake()
    expect(body.isAsleep).toBe(false)
    expect(largest(run(1), ({ breath }) => breath)).toBeGreaterThan(0)
    run(IDLE.sleep + 3)
    body.touch()
    expect(body.isAsleep).toBe(false)
  })

  it('is weaker on the detail plan', () => {
    const sway = (zoom: number) => {
      const { state, run } = createBody()
      state.view = { ...state.view, zoom }
      return largest(run(20), ({ chest }) => chest)
    }

    expect(sway(1) / sway(0)).toBeCloseTo(0.35, 6)
    expect(sway(-1)).toBe(sway(0))
  })
})

describe('the gaze', () => {
  /** Где голова, когда нашла точку. */
  const gaze = (x: number, y: number, { turn = 0, zoom = 0, isTouch = false } = {}) => {
    const { state, run, lookAt } = createBody({ turn })
    state.view = { ...state.view, zoom }
    lookAt(x, y, isTouch)
    return last(run(1))
  }

  it('turns the head to the cursor and stops at the limits of the neck', () => {
    expect(gaze(FACE.x + 200, FACE.y).head).toBeGreaterThan(0.2)
    expect(gaze(FACE.x - 200, FACE.y).head).toBeCloseTo(-gaze(FACE.x + 200, FACE.y).head, 6)
    expect(gaze(FACE.x, FACE.y - 200).nod).toBeLessThan(-0.1)
    expect(gaze(FACE.x, FACE.y + 200).nod).toBeGreaterThan(0.1)

    expect(gaze(FACE.x + 9000, FACE.y).head).toBeCloseTo(0.7 * 0.85, 2)
    expect(gaze(FACE.x, FACE.y - 9000).nod).toBeCloseTo(-0.28 * 0.85, 2)
    expect(gaze(FACE.x, FACE.y + 9000).nod).toBeCloseTo(0.32 * 0.85, 2)
  })

  it('looks at the same point from any turn, a full turn included, and not from behind', () => {
    // Голова повёрнута к зрителю, хотя стопы смотрят вбок
    expect(gaze(FACE.x, FACE.y, { turn: 0.5 }).head).toBeCloseTo(-0.5 * 0.85, 2)
    expect(gaze(FACE.x, FACE.y, { turn: 0.5 + 4 * Math.PI }).head).toBeCloseTo(-0.5 * 0.85, 2)
    expect(gaze(FACE.x + 300, FACE.y - 300, { turn: Math.PI })).toMatchObject({ head: 0, nod: 0 })
  })

  it('is weaker for a finger and on the detail plan', () => {
    const { head } = gaze(FACE.x + 200, FACE.y)

    expect(gaze(FACE.x + 200, FACE.y, { isTouch: true }).head / head).toBeCloseTo(0.55 / 0.85, 3)
    expect(gaze(FACE.x + 200, FACE.y, { zoom: 1 }).head / head).toBeCloseTo(0.3, 3)
  })

  it('starts in the first frame and lets go when there is nothing to look at', () => {
    const { body, state, run, lookAt } = createBody()
    lookAt(FACE.x + 300, FACE.y)
    const [first] = run(1 / 60)
    expect(first.head).toBeGreaterThan(DEGREE)
    expect(body.isMoving).toBe(true)
    run(1)
    expect(body.isMoving).toBe(false)

    state.pointer = { ...state.pointer, point: null }
    run(1.3)
    expect(body.offsets.head).toBeCloseTo(0, 2)
    expect(body.isMoving).toBe(false)
  })
})

it('nods to a new mask and returns', () => {
  const { body, run } = createBody()
  body.nod()

  const frames = run(1)

  const nod = largest(frames, (offsets) => offsets.nod) / DEGREE
  expect(nod).toBeGreaterThan(3)
  expect(nod).toBeLessThan(5)
  expect(largest(frames, ({ drop }) => drop)).toBeGreaterThan(0.002)
  expect(last(frames).nod).toBeCloseTo(0, 3)
  expect(body.isMoving).toBe(false)
})
