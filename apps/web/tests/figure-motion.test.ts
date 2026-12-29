import { configure, runInAction } from 'mobx'
import { Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { IDLE } from '#src/controllers/constants'
import { FigureController } from '#src/controllers/figure'
import { FigureView } from '#src/views/figure'
import { RoomView } from '#src/views/room'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

import { createFigure } from './fixtures/figure'
import { createViewStage } from './fixtures/view-stage'

configure({ enforceActions: 'always' })

/** Фигура в маске на настоящей камере, жестах и тикере. */
const setup = async (options: Parameters<typeof createViewStage>[0] = {}) => {
  const stage = createViewStage({ ...options, isMaskShown: false })
  const view = new FigureView()
  stage.controller.turntable.add(view.root)
  const setOffsets = vi.spyOn(view, 'setOffsets')
  const figure = new FigureController(
    stage.mask,
    { load: async () => createFigure() },
    view,
    new RoomView(),
    stage.ticker,
    false,
    stage.store,
    stage.gestures,
    stage.controller,
    stage.page
  )
  figure.mount()
  await figure.wait(new AbortController().signal)
  stage.show(true)
  stage.frame()

  /** Выдаёт кадры экрана с частотой `rate` и возвращает, сколько из них нарисовано. */
  const run = (seconds: number, rate = 60): number => {
    const before = stage.drawn()
    for (let i = 0; i < Math.round(seconds * rate); i++) stage.frame(1000 / rate)
    return stage.drawn() - before
  }
  /** Куда смотрит стопа. */
  const heading = () => {
    const [heel, toe] = [view.soles[0].heel, view.soles[0].toe].map((end) => end.getWorldPosition(new Vector3()))
    return Math.atan2(toe.x - heel.x, toe.z - heel.z)
  }
  return {
    ...stage,
    figure,
    view,
    run,
    offsets: () => setOffsets.mock.lastCall![0],
    heading,
    isStill: () => Object.values(setOffsets.mock.lastCall![0]).every((value) => value === 0),
    wearAnother: () => runInAction(() => (stage.mask.shown = { ...SHOWROOM_FIXTURE })),
  }
}

describe('the figure under a finger', () => {
  it('turns the feet with the finger in the very same frame and the chest after them', async () => {
    const { down, move, frame, turn, heading, offsets } = await setup()
    down(300, 450)
    frame()
    const [before, from] = [heading(), turn()]

    move(400, 450)
    frame()

    const angle = turn() - from
    expect(angle).toBeCloseTo(Math.PI / 9, 9)
    expect(heading() - before).toBeCloseTo(angle, 6)
    expect(offsets().chest).toBeLessThan(-0.1)
    // Голова идёт со стопами: от них её уводит только взгляд за пальцем
    expect(Math.abs(offsets().head)).toBeLessThan(0.06)
  })

  it('steps after the camera: a turn by a key moves the feet and the body in one frame', async () => {
    const { store, frame, turn, offsets } = await setup()
    frame()
    const from = turn()
    store.turnBy(1)

    frame()

    expect(turn()).toBeGreaterThan(from)
    expect(offsets().hips).toBeLessThan(0)
  })

  it('keeps real time through a hang while it is held and pauses when it is not', async () => {
    const { down, move, up, frame, run, turn, offsets } = await setup()
    down(300, 450)
    run(0.1)
    // За время подвисания палец ушёл на радиан: стопы уже там, грудь прошла все 0,3 секунды и почти догнала
    move(300 + 900 / Math.PI, 450)
    frame(300)
    expect(offsets().chest).toBeLessThan(0)
    expect(offsets().chest).toBeGreaterThan(-0.2)

    run(1)
    for (let i = 1; i <= 6; i++) {
      move(586 + 20 * i, 450)
      frame()
    }
    up()
    const from = turn()
    frame(300)
    // Инерция прошла столько, сколько проходит за 0,1 секунды, и грудь ещё в пути
    expect(turn() - from).toBeLessThan(0.4)
    expect(Math.abs(offsets().chest)).toBeGreaterThan(0.08)
  })
})

describe('the figure left alone', () => {
  it('draws every frame while it moves, 30 a second in the idle and none asleep', async () => {
    const { store, run, frame, drawn, offsets } = await setup()
    store.turnBy(1)
    expect(run(0.5)).toBe(30)

    run(5)
    expect(run(2)).toBe(60)
    expect(run(2, 120)).toBe(60)
    expect(offsets().breath).not.toBe(0)

    run(IDLE.sleep)
    const before = drawn()
    for (let i = 0; i < 100; i++) expect(frame()).toBe(false)
    expect(drawn()).toBe(before)
    expect(offsets().breath).toBeCloseTo(0, 9)
  })

  it.each([
    { name: 'a cursor', act: ({ hover }: Awaited<ReturnType<typeof setup>>) => hover(100, 100) },
    { name: 'a finger', act: ({ down }: Awaited<ReturnType<typeof setup>>) => down(100, 100) },
    { name: 'a key', act: ({ store }: Awaited<ReturnType<typeof setup>>) => store.zoomIn() },
    { name: 'a new mask', act: ({ wearAnother }: Awaited<ReturnType<typeof setup>>) => wearAnother() },
  ])('is woken up by $name', async ({ act }) => {
    const stage = await setup()
    stage.run(IDLE.sleep + 5)
    expect(stage.frame()).toBe(false)

    act(stage)

    expect(stage.run(1)).toBeGreaterThan(20)
  })

  it('stands on a hidden page and goes on from the same place', async () => {
    const { run, hidePage, offsets } = await setup()
    run(8)
    const before = offsets()

    hidePage(true)
    expect(run(60)).toBe(0)
    hidePage(false)
    run(1 / 60)

    for (const [name, value] of Object.entries(offsets())) {
      expect(value, name).toBeCloseTo(before[name as keyof typeof before], 2)
    }
    expect(run(1)).toBe(30)
  })
})

describe('the figure on a slow phone', () => {
  it('stands in the idle without a frame but still answers a finger', async () => {
    const { ticker, down, move, up, run, offsets } = await setup()
    run(8)
    expect(offsets().breath).not.toBe(0)

    ticker.setLimits({ fps: () => 30, isIdleAllowed: false })
    // Начатый вдох не обрывается, а гаснет
    run(2.1)
    expect(offsets().breath).toBeCloseTo(0, 9)
    expect(run(10)).toBe(0)

    down(300, 450)
    move(400, 450)
    run(0.1)
    expect(offsets().chest).toBeLessThan(-0.1)
    up()
    run(3)
    expect(run(10)).toBe(0)
  })

  it('goes on breathing when the phone gets better', async () => {
    const { ticker, down, up, run, offsets } = await setup()
    ticker.setLimits({ fps: () => 30, isIdleAllowed: false })
    run(10)

    down(300, 450)
    run(0.1)
    ticker.setLimits({ fps: () => Infinity, isIdleAllowed: true })
    up()
    run(6)

    expect(offsets().breath).not.toBe(0)
  })
})

describe('the figure and the page', () => {
  it('follows the cursor over the page and lets it go', async () => {
    const { hover, leave, run, offsets } = await setup()
    hover(1400, 20)
    run(0.5)
    expect(offsets().head).toBeGreaterThan(0.4)
    expect(offsets().nod).toBeLessThan(-0.05)

    leave()
    run(1.5)
    expect(offsets().head).toBeCloseTo(0, 2)
  })

  it('nods to the next mask but not to the first one', async () => {
    const { run, wearAnother, offsets, isStill } = await setup()
    run(0.1)
    expect(isStill()).toBe(true)

    wearAnother()
    run(0.1)
    expect(offsets().nod).toBeGreaterThan(0.04)
  })

  it('returns to the stance and asks for nothing when the mask is gone', async () => {
    const { store, run, show, settle, isStill, drawn } = await setup()
    store.turnBy(2)
    run(0.2)

    show(false)
    settle()

    expect(isStill()).toBe(true)
    const before = drawn()
    run(10)
    expect(drawn()).toBe(before)
    // Следующая маска: тело начинает от стойки, а не от прошлого поворота
    show(true)
    run(0.1)
    expect(isStill()).toBe(true)
  })

  it('stops for good when destroyed', async () => {
    const { figure, run, hover, store, settle, isStill } = await setup()
    run(4)

    figure.destroy()
    settle()
    hover(100, 100)
    store.turnBy(1)
    settle()

    expect(isStill()).toBe(true)
  })
})

describe('the figure with reduced motion', () => {
  it('turns as a whole and draws only what has changed', async () => {
    const { hover, down, move, up, run, wearAnother, turn, isStill } = await setup({ isReduced: true })
    run(0.1)
    expect(run(10)).toBe(0)

    hover(1400, 20)
    down(300, 450)
    expect(run(1)).toBe(0)
    const from = turn()
    move(500, 450)
    expect(run(1)).toBe(1)
    expect(turn() - from).toBeCloseTo((2 * Math.PI) / 9, 9)
    up()
    wearAnother()
    run(1)

    expect(isStill()).toBe(true)
  })

  it('obeys the setting changed on the way', async () => {
    const { run, reduceMotion, offsets, isStill } = await setup()
    run(8)
    expect(offsets().breath).not.toBe(0)

    reduceMotion(true)
    expect(isStill()).toBe(true)
    expect(run(5)).toBe(1)

    reduceMotion(false)
    run(8)
    expect(offsets().breath).not.toBe(0)
  })
})
