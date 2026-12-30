import { configure, observable, runInAction } from 'mobx'
import { describe, expect, it } from 'vitest'

import { TourStore } from '#src/stores/tour'
import { DEMO_SHARE, TOUR_DEMO, TOUR_GOAL, TOUR_MEMORY, TOUR_PHASE, TOUR_STEP } from '#src/stores/tour-constants'
import { ViewStore } from '#src/stores/view'
import { MASK_TURN, VIEW_PLAN } from '#src/stores/view-constants'

configure({ enforceActions: 'always' })

const FINGER = 1

const createStorage = (values: Record<string, string> = {}) => {
  const memory = new Map(Object.entries(values))
  return {
    memory,
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
  }
}

const createTour = (storage: Pick<Storage, 'getItem' | 'setItem'> = createStorage()) => {
  const view = new ViewStore()
  const mask = observable<{ shownId: string | null }>({ shownId: 'red' })
  const tour = new TourStore(view, mask, { localStorage: storage as Storage })
  /** Как страница: после каждого изменения вида стор смотрит, что изменилось. */
  const act = (change: () => void) => {
    runInAction(change)
    tour.notice()
  }
  return { view, mask, tour, act }
}

/** Проходит шаг до конца и переходит к следующему. */
const pass = ({ tour, act }: ReturnType<typeof createTour>, change: () => void) => {
  tour.takeOver()
  act(change)
  expect(tour.phase).toBe(TOUR_PHASE.praise)
  tour.advance()
}

describe('TourStore', () => {
  it('offers itself until the visitor finishes or skips it', () => {
    const storage = createStorage()
    const { tour } = createTour(storage)

    tour.offer(true)
    expect(tour).toMatchObject({ phase: TOUR_PHASE.step, step: TOUR_STEP.turn, isShowing: true })

    // Ушли со страницы посреди тура: увиденным он не считается
    tour.close()
    tour.offer(true)
    expect(tour.isOn).toBe(true)

    tour.skip()
    tour.offer(true)
    expect(tour.isOn).toBe(false)
    const next = createTour(storage).tour
    next.offer(true)
    expect(next.isOn).toBe(false)

    // Из помощи он открывается всегда
    next.open(true)
    expect(next.isOn).toBe(true)
  })

  it('works when the browser does not let it remember anything', () => {
    const refuse = () => {
      throw new DOMException('Denied', 'SecurityError')
    }
    const { tour } = createTour({ getItem: refuse, setItem: refuse })

    tour.offer(true)
    expect(tour.isOn).toBe(true)
    tour.skip()
    tour.offer(true)
    expect(tour.isOn).toBe(false)
    tour.setSingleKeys(false)
    expect(tour.singleKeys).toBe(false)
  })

  it('remembers that single-key shortcuts are off', () => {
    const storage = createStorage()
    expect(createTour(storage).tour.singleKeys).toBe(true)
    createTour(storage).tour.setSingleKeys(false)
    expect(createTour(storage).tour.singleKeys).toBe(false)
    createTour(storage).tour.setSingleKeys(true)
    expect(createTour(storage).tour.singleKeys).toBe(true)
  })

  it('goes through the steps and says goodbye', () => {
    const storage = createStorage()
    const parts = createTour(storage)
    const { tour, view, mask } = parts
    tour.offer(true)
    expect(tour.steps).toHaveLength(4)

    pass(parts, () => view.turnBy(TOUR_GOAL.turn))
    expect(tour.step).toBe(TOUR_STEP.closer)
    pass(parts, () => view.zoomIn())
    expect(tour.step).toBe(TOUR_STEP.back)
    pass(parts, () => view.showPlan(VIEW_PLAN.full))
    expect(tour.step).toBe(TOUR_STEP.swap)
    expect(storage.memory.has(TOUR_MEMORY.seen)).toBe(false)
    pass(parts, () => (mask.shownId = 'green'))

    expect(tour).toMatchObject({ phase: TOUR_PHASE.farewell, isOn: false })
    expect(storage.memory.has(TOUR_MEMORY.seen)).toBe(true)
    tour.close()
    expect(tour.phase).toBe(TOUR_PHASE.off)
  })

  it('has no step about another mask when there is only one', () => {
    const parts = createTour()
    const { tour, view } = parts
    tour.offer(false)

    pass(parts, () => view.turnBy(-1))
    pass(parts, () => view.zoomIn())
    pass(parts, () => view.showPlan(VIEW_PLAN.full))
    expect(tour.phase).toBe(TOUR_PHASE.farewell)
  })

  it('skips the steps done ahead of their turn', () => {
    const parts = createTour()
    const { tour, view, mask, act } = parts
    tour.offer(true)

    act(() => view.zoomIn())
    act(() => (mask.shownId = 'green'))
    expect(tour).toMatchObject({ phase: TOUR_PHASE.step, step: TOUR_STEP.turn, nextStep: TOUR_STEP.turn })

    pass(parts, () => view.turnBy(1))
    expect(tour.step).toBe(TOUR_STEP.back)
    pass(parts, () => view.showPlan(VIEW_PLAN.full))
    expect(tour.phase).toBe(TOUR_PHASE.farewell)
  })

  it('counts a turn made in small pieces in any direction, but not a smaller one', () => {
    const { tour, view, act } = createTour()
    tour.offer(true)

    act(() => view.turnBy(TOUR_GOAL.turn * 0.4))
    act(() => view.turnBy(-TOUR_GOAL.turn * 0.4))
    expect(tour.done.size).toBe(0)
    act(() => view.turnBy(TOUR_GOAL.turn * 0.4))
    expect([...tour.done]).toEqual([TOUR_STEP.turn])
  })

  it('does not count the first mask as another one', () => {
    const { tour, mask, act } = createTour()
    runInAction(() => (mask.shownId = null))
    tour.offer(true)
    act(() => (mask.shownId = 'red'))
    expect(tour.done.size).toBe(0)
  })

  it('shows every step on the figure and never counts its own moves', () => {
    const parts = createTour()
    const { tour, view } = parts
    tour.offer(true)
    const play = (step: keyof typeof TOUR_DEMO, read: () => number) => {
      const { duration } = TOUR_DEMO[step]
      const values: number[] = []
      for (let time = 0; time <= (2 * duration) / DEMO_SHARE; time += 80) {
        tour.play(time)
        tour.notice()
        values.push(read())
      }
      expect(tour).toMatchObject({ phase: TOUR_PHASE.step, step, isShowing: true })
      return [Math.min(...values), Math.max(...values)]
    }

    const [left, right] = play('turn', () => view.turn)
    expect(left).toBeCloseTo(MASK_TURN - TOUR_DEMO.turn.angle, 1)
    expect(right).toBeCloseTo(MASK_TURN + TOUR_DEMO.turn.angle, 1)
    pass(parts, () => view.turnBy(1))

    const [far, near] = play('closer', () => view.zoom)
    expect(far).toBe(0)
    expect(near).toBeCloseTo(TOUR_DEMO.closer.zoom, 1)
    pass(parts, () => view.zoomIn())

    view.showPlan(VIEW_PLAN.close)
    tour.notice()
    tour.resume()
    tour.resume()
    const [farther, start] = play('back', () => view.zoom)
    expect(start).toBe(0)
    expect(farther).toBeCloseTo(-TOUR_DEMO.back.share, 1)
  })

  it('opens the next room only in the last step and while the visitor does nothing', () => {
    const stage = createTour()
    const { tour, view } = stage
    const next = { title: 'Blue', roomColor: '#7090c0' }
    tour.suggest(next)
    tour.offer(true)
    expect(tour.peek).toBeNull()

    pass(stage, () => view.turnTo(9))
    pass(stage, () => view.zoomTo(1))
    pass(stage, () => view.zoomTo(-1))
    expect(tour.step).toBe(TOUR_STEP.swap)
    expect(tour.peek).toEqual(next)

    tour.hold(FINGER)
    expect(tour.peek).toBeNull()
    tour.release(FINGER)
    // Первое ожидание помнит касание, второе уже нет
    tour.resume()
    expect(tour.peek).toBeNull()
    tour.resume()
    expect(tour.peek).toEqual(next)

    tour.suggest(null)
    expect(tour.peek).toBeNull()
  })

  it('stops the show where it is as soon as the visitor takes over', () => {
    const { tour, view } = createTour()
    tour.offer(true)
    tour.play(TOUR_DEMO.turn.duration / 4)
    const { turn } = view
    expect(turn).not.toBe(MASK_TURN)

    tour.hold(FINGER)
    tour.play(TOUR_DEMO.turn.duration / 2)
    expect(tour.isShowing).toBe(false)
    expect(view.turn).toBe(turn)

    // Пока палец на экране и сразу после него показ ждёт
    tour.resume()
    tour.resume()
    expect(tour.isShowing).toBe(false)
    tour.release(FINGER)
    tour.resume()
    expect(tour.isShowing).toBe(true)
    // Продолжает от того места, где фигуру оставили
    tour.play(0)
    expect(view.turn).toBe(turn)
  })

  it('does not leave the figure between the plans when the visitor only touched the screen', () => {
    const parts = createTour()
    const { tour, view } = parts
    tour.offer(true)
    pass(parts, () => view.turnBy(1))
    pass(parts, () => view.zoomIn())
    view.showPlan(VIEW_PLAN.close)
    tour.notice()
    tour.resume()
    tour.resume()
    tour.play(TOUR_DEMO.back.duration / 2)
    expect(view.isBetweenPlans).toBe(true)

    tour.hold(FINGER)
    expect(view.isBetweenPlans).toBe(true)
    tour.release(FINGER)
    expect(view.zoom).toBe(0)
    tour.notice()
    expect(tour.done.has(TOUR_STEP.back)).toBe(false)
  })

  it('starts the step about moving away from the close plan', () => {
    const parts = createTour()
    const { tour, view, act } = parts
    tour.offer(true)
    act(() => view.zoomIn())
    act(() => view.zoomTo(-0.9))
    expect(view.plan).toBe(VIEW_PLAN.full)

    pass(parts, () => view.turnBy(1))
    expect(tour.step).toBe(TOUR_STEP.back)
    expect(view.zoom).toBe(0)
  })
})
