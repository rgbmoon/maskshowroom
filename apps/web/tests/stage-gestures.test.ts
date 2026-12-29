import { describe, expect, it, vi } from 'vitest'

import { StageGestures } from '#src/engine/stage-gestures'

import { STAGE_LEFT, createHands } from './fixtures/view-stage'

const setup = () => {
  const hands = createHands()
  const handlers = {
    onGrab: vi.fn(),
    onDrag: vi.fn(),
    onRelease: vi.fn(),
    onPinch: vi.fn(),
    onPinchEnd: vi.fn(),
    onWheel: vi.fn(),
    onDoubleTap: vi.fn(),
  }
  const gestures = new StageGestures(hands.element, hands.window)
  gestures.start(handlers)
  const wait = (ms: number) => (hands.clock.time += ms)
  const tap = (x = 100, y = 100, duration = 80) => {
    hands.down(x, y)
    wait(duration)
    hands.up()
  }
  return { ...hands, ...handlers, gestures, wait, tap }
}

describe('StageGestures', () => {
  it('reports the way of one finger and the speed it left with', () => {
    const { down, move, up, wait, onGrab, onDrag, onRelease, captured } = setup()

    down(100, 100)
    expect(onGrab).toHaveBeenCalledOnce()
    expect(captured).toEqual([1])
    for (const x of [110, 125, 140]) {
      wait(20)
      move(x, 90)
    }
    wait(5)
    up()

    expect(onDrag.mock.calls).toEqual([
      [10, -10],
      [15, 0],
      [15, 0],
    ])
    expect(onRelease.mock.calls).toEqual([[expect.closeTo(40 / 0.06, 6)]])
  })

  it('leaves no speed when the finger stood still before the release', () => {
    const { down, move, up, wait, onRelease } = setup()
    down(100, 100)
    wait(20)
    move(160, 100)

    wait(91)
    up()

    expect(onRelease.mock.calls).toEqual([[0]])
  })

  it('switches between the turn and the pinch without a jump', () => {
    const { down, move, up, wait, onGrab, onDrag, onPinch, onPinchEnd, onRelease } = setup()
    down(100, 100, 1)
    down(200, 100, 2)
    // Третий палец ничего не меняет
    down(500, 500, 3)
    move(600, 600, 3)
    move(300, 100, 2)
    move(0, 100, 1)
    expect(onPinch.mock.calls).toEqual([[2], [1.5]])
    expect(onDrag).not.toHaveBeenCalled()

    wait(10)
    up(1)
    expect(onPinchEnd).toHaveBeenCalledOnce()
    expect(onRelease).not.toHaveBeenCalled()
    // Оставшийся палец ведёт от своего места, а не от места первого
    wait(10)
    move(310, 100, 2)
    expect(onDrag.mock.calls).toEqual([[10, 0]])

    // Пальцы уходят не одновременно: сдвиг второго за это время — не бросок
    up(2)
    expect(onRelease.mock.calls).toEqual([[0]])
    expect(onGrab).toHaveBeenCalledOnce()
  })

  it.each([
    { name: 'two quick taps', second: [105, 100, 80, 300], count: 1 },
    { name: 'a long pause between the taps', second: [100, 100, 80, 341], count: 0 },
    { name: 'a long second press', second: [100, 100, 260, 100], count: 0 },
    { name: 'taps in different places', second: [200, 100, 80, 100], count: 0 },
  ])('counts a double tap: $name', ({ second: [x, y, duration, pause], count }) => {
    const { tap, wait, onDoubleTap } = setup()

    tap()
    wait(pause)
    tap(x, y, duration)

    expect(onDoubleTap).toHaveBeenCalledTimes(count)
  })

  it('takes neither a drag nor a third tap for a double tap', () => {
    const { tap, down, move, up, wait, onDoubleTap } = setup()

    tap()
    wait(50)
    down(100, 100)
    move(110, 100)
    up()
    expect(onDoubleTap).not.toHaveBeenCalled()

    for (let i = 0; i < 3; i++) {
      wait(50)
      tap()
    }
    expect(onDoubleTap).toHaveBeenCalledOnce()
  })

  it.each([
    { name: 'pointercancel', end: ({ send }: ReturnType<typeof setup>) => send('pointercancel', 1, { buttons: 0 }) },
    { name: 'lost capture', end: ({ send }: ReturnType<typeof setup>) => send('lostpointercapture', 1) },
    { name: 'lost window', end: ({ blur }: ReturnType<typeof setup>) => blur() },
    {
      name: 'a move without the button',
      end: ({ move }: ReturnType<typeof setup>) => move(400, 100, 1, { buttons: 0 }),
    },
    {
      name: 'a move with the right button only',
      end: ({ move }: ReturnType<typeof setup>) => move(400, 100, 1, { buttons: 2 }),
    },
  ])('lets go without a throw: $name', ({ end }) => {
    const hands = setup()
    hands.down(100, 100)
    hands.wait(20)
    hands.move(150, 100)
    hands.onDrag.mockClear()

    end(hands)
    hands.move(500, 100)
    hands.up()

    expect(hands.onRelease.mock.calls).toEqual([[0]])
    expect(hands.onDrag).not.toHaveBeenCalled()
    // Следующий жест начинается как обычно
    hands.down(10, 10)
    hands.move(20, 10)
    expect(hands.onDrag.mock.calls).toEqual([[10, 0]])
  })

  it('ignores the right button and a hover', () => {
    const { down, move, onGrab, onDrag } = setup()

    move(50, 50, 1, { buttons: 0 })
    down(100, 100, 1, { button: 2, buttons: 2 })
    move(150, 100, 1, { buttons: 2 })

    expect(onGrab).not.toHaveBeenCalled()
    expect(onDrag).not.toHaveBeenCalled()
  })

  it('zooms with the wheel evenly and does not let the page zoom', () => {
    const { wheel, onWheel } = setup()

    const events = [wheel(-100), wheel(100), wheel(-3, { deltaMode: 1 }), wheel(-10, { ctrlKey: true }), wheel(-9000)]

    const factors = onWheel.mock.calls.map(([factor]) => factor as number)
    expect(factors[0]).toBeGreaterThan(1)
    expect(factors[0] * factors[1]).toBeCloseTo(1, 9)
    expect(factors[2]).toBeCloseTo(Math.exp(0.096), 9)
    expect(factors[3]).toBeCloseTo(Math.exp(0.1), 9)
    expect(factors[4]).toBeCloseTo(Math.exp(0.3), 9)
    expect(events.every((event) => event.defaultPrevented)).toBe(true)
  })

  it('pinches on a trackpad in Safari by the accumulated scale', () => {
    const { trackpad, onPinch, onPinchEnd } = setup()

    const events = [
      trackpad('gesturestart', 1),
      trackpad('gesturechange', 1.5),
      trackpad('gesturechange', 3),
      trackpad('gesturechange', 1.5),
      trackpad('gestureend', 1.5),
    ]
    // Следующий жест отсчитывается заново
    trackpad('gesturestart', 1)
    trackpad('gesturechange', 2)

    expect(onPinch.mock.calls).toEqual([[1.5], [2], [0.5], [2]])
    expect(onPinchEnd).toHaveBeenCalledOnce()
    expect(events.every((event) => event.defaultPrevented)).toBe(true)
  })

  it.each([0, -1, NaN, Infinity])('skips a broken trackpad scale: %s', (scale) => {
    const { trackpad, onPinch } = setup()

    trackpad('gesturestart', scale)
    trackpad('gesturechange', 2)
    trackpad('gesturechange', scale)
    trackpad('gesturechange', 3)

    expect(onPinch.mock.calls).toEqual([[2], [1.5]])
  })

  it('counts a pinch by the fingers when Safari on a phone reports both', () => {
    const { down, move, up, trackpad, onPinch, onPinchEnd } = setup()
    down(100, 100, 1)
    down(200, 100, 2)

    const events = [trackpad('gesturestart', 1)]
    move(300, 100, 2)
    events.push(trackpad('gesturechange', 2))
    expect(onPinch.mock.calls).toEqual([[2]])

    up(2)
    up(1)
    // Опоздавшие события: пальцев уже нет, но жест начинали они
    events.push(trackpad('gesturechange', 3), trackpad('gestureend', 3))
    expect(onPinch).toHaveBeenCalledOnce()
    expect(onPinchEnd).toHaveBeenCalledOnce()
    expect(events.every((event) => event.defaultPrevented)).toBe(true)
  })

  it.each([
    { name: 'stop', end: ({ gestures }: ReturnType<typeof setup>) => gestures.stop() },
    { name: 'lost window', end: ({ blur }: ReturnType<typeof setup>) => blur() },
    { name: 'pointerdown', end: ({ down }: ReturnType<typeof setup>) => down(100, 100) },
  ])('finishes a trackpad pinch once: $name', ({ end }) => {
    const hands = setup()
    hands.trackpad('gesturestart', 1)
    hands.trackpad('gesturechange', 2)

    end(hands)
    hands.trackpad('gesturechange', 3)
    hands.trackpad('gestureend', 3)

    expect(hands.onPinch.mock.calls).toEqual([[2]])
    expect(hands.onPinchEnd).toHaveBeenCalledOnce()
  })

  it('reports the cursor over the whole page and forgets it when it leaves', () => {
    const { gestures, hover, leave } = setup()
    const onPointer = vi.fn()
    const stop = gestures.watchPointer(onPointer)

    hover(500, 700)
    expect(onPointer).toHaveBeenLastCalledWith({
      point: { x: 500 - STAGE_LEFT, y: 700 },
      isTouch: false,
      isHeld: false,
    })
    onPointer.mockClear()
    // Перешёл с одного элемента на другой
    leave({})
    expect(onPointer).not.toHaveBeenCalled()
    leave()
    expect(onPointer).toHaveBeenLastCalledWith({ point: null, isTouch: false, isHeld: false })

    onPointer.mockClear()
    stop()
    hover(100, 100)
    expect(onPointer).not.toHaveBeenCalled()
  })

  it('reports the only finger while it is on the stage', () => {
    const { gestures, down, move, up } = setup()
    const onPointer = vi.fn()
    gestures.watchPointer(onPointer)
    const touch = (x: number) => ({ point: { x: x - STAGE_LEFT, y: 100 }, isTouch: true, isHeld: true })

    // Палец листает страницу мимо сцены
    move(300, 100)
    expect(onPointer).not.toHaveBeenCalled()
    expect(gestures.isHeld).toBe(false)

    down(100, 100, 1)
    expect(onPointer).toHaveBeenLastCalledWith(touch(100))
    move(150, 100, 1)
    expect(onPointer).toHaveBeenLastCalledWith(touch(150))
    down(300, 100, 2)
    expect(onPointer).toHaveBeenLastCalledWith({ point: null, isTouch: true, isHeld: true })
    up(1)
    expect(onPointer).toHaveBeenLastCalledWith(touch(300))
    expect(gestures.isHeld).toBe(true)
    up(2)
    expect(gestures.isHeld).toBe(false)
    expect(onPointer).toHaveBeenLastCalledWith({ point: null, isTouch: false, isHeld: false })
  })

  it('keeps the cursor of a mouse that holds the stage and lets it go when stopped', () => {
    const { gestures, down, move } = setup()
    const onPointer = vi.fn()
    gestures.watchPointer(onPointer)
    const mouse = { pointerType: 'mouse' }

    down(100, 100, 1, mouse)
    move(200, 100, 1, mouse)
    const point = { x: 200 - STAGE_LEFT, y: 100 }
    expect(onPointer).toHaveBeenLastCalledWith({ point, isTouch: false, isHeld: true })

    gestures.stop()
    expect(onPointer).toHaveBeenLastCalledWith({ point, isTouch: false, isHeld: false })
  })

  it('forgets the gesture and leaves the page alone when stopped', () => {
    const { down, move, wheel, gestures, onDrag, onWheel } = setup()
    down(100, 100)

    gestures.stop()
    move(150, 100)

    expect(wheel(100).defaultPrevented).toBe(false)
    expect(onDrag).not.toHaveBeenCalled()
    expect(onWheel).not.toHaveBeenCalled()
  })
})
