import { configure } from 'mobx'
import { SpotLight } from 'three'
import { describe, expect, it } from 'vitest'

import { CAMERA_FLOOR_MIN, FACE_HEIGHT } from '#src/controllers/constants'
import { MASK_TURN, TILT_MAX, TILT_MIN, VIEW_PLAN } from '#src/stores/view-constants'

import { createViewStage } from './fixtures/view-stage'

configure({ enforceActions: 'always' })

type Stage = ReturnType<typeof createViewStage>

/** Бросок вправо со скоростью примерно 1 пиксель в миллисекунду. */
const throwRight = ({ down, move, up, frame }: Stage) => {
  down(700, 450)
  for (let i = 1; i <= 4; i++) {
    frame(16)
    move(700 + 16 * i, 450)
  }
  up()
}

/** Щипок из двух пальцев: каждый шаг — новое расстояние между ними. */
const pinch = ({ down, move, up, frame }: Stage, spreads: number[]) => {
  down(700 - spreads[0] / 2, 450, 1)
  down(700 + spreads[0] / 2, 450, 2)
  for (const spread of spreads.slice(1)) {
    move(700 - spread / 2, 450, 1)
    move(700 + spread / 2, 450, 2)
    frame()
  }
  up(1)
  up(2)
}

describe('CameraController: the turn', () => {
  it('follows the finger in the very same frame, half a turn per the smaller side', () => {
    const { down, move, frame, turn, drawn } = createViewStage()
    down(300, 450)

    move(600, 450)
    // Узел уже повёрнут, осталось нарисовать
    expect(turn()).toBeCloseTo(MASK_TURN + Math.PI / 3, 9)
    const before = drawn()
    expect(frame()).toBe(true)
    expect(drawn()).toBe(before + 1)
    expect(turn()).toBeCloseTo(MASK_TURN + Math.PI / 3, 9)

    // Палец лежит неподвижно: рисовать нечего
    expect(frame()).toBe(false)
    move(150, 450)
    expect(turn()).toBeCloseTo(MASK_TURN - Math.PI / 6, 9)
  })

  it('turns slower on the detail plan', () => {
    const { store, settle, down, move, turn } = createViewStage()
    store.showPlan(VIEW_PLAN.detail)
    settle()

    down(300, 450)
    move(600, 450)

    expect(turn()).toBeCloseTo(MASK_TURN + Math.PI / 3 / 1.8, 9)
  })

  it('glides after a throw and stops where the exponent leads', () => {
    const stage = createViewStage()
    throwRight(stage)
    const start = stage.turn()
    const speed = (1000 * Math.PI) / 900

    stage.frame(16)
    stage.frame(84)
    expect(stage.turn() - start).toBeCloseTo((speed / 5.5) * (1 - Math.exp(-0.55)), 3)
    stage.settle()
    expect(stage.turn() - start).toBeCloseTo(speed / 5.5, 6)
    expect(stage.turn()).toBe(stage.store.turn)
  })

  it('does not start faster than 5 rad/s', () => {
    const { down, move, up, frame, settle, turn } = createViewStage()
    down(100, 450)
    frame(16)
    move(1300, 450)
    up()
    const start = turn()

    settle()

    expect(turn() - start).toBeCloseTo(5 / 5.5, 6)
  })

  it('does not glide when the finger stood still', () => {
    const { down, move, up, frame, clock, turn } = createViewStage()
    down(700, 450)
    frame(16)
    move(800, 450)
    frame()
    const before = turn()

    clock.time += 91
    up()

    expect(frame()).toBe(false)
    expect(turn()).toBe(before)
  })

  it('stops the glide under a new finger', () => {
    const stage = createViewStage()
    throwRight(stage)
    stage.frame()
    stage.frame()
    const caught = stage.turn()

    stage.down(700, 450)
    stage.settle()

    expect(stage.turn()).toBe(caught)
    stage.move(709, 450)
    expect(stage.turn()).toBeCloseTo(caught + Math.PI / 100, 9)
  })

  it('springs to a command, also in the middle of a glide', () => {
    const stage = createViewStage()
    stage.store.turnBy(1)
    stage.frame()
    stage.frame()
    expect(stage.turn()).toBeGreaterThan(MASK_TURN)
    expect(stage.turn()).toBeLessThan(MASK_TURN + 1)
    stage.settle()
    expect(stage.turn()).toBe(MASK_TURN + 1)

    throwRight(stage)
    stage.frame()
    const before = stage.turn()
    stage.frame()
    const step = stage.turn() - before
    stage.store.turnBy(0.5)
    stage.frame()
    // Скорость инерции переходит в пружину: рывка назад нет
    expect(stage.turn() - before).toBeGreaterThan(1.5 * step)
    stage.settle()
    expect(stage.turn()).toBe(stage.store.turn)
  })
})

describe('CameraController: the tilt', () => {
  it('moves the camera around the face behind a spring', () => {
    const { down, move, settle, tilt, camera, project } = createViewStage()
    const face = project(0, 0)
    down(700, 100)

    move(700, 200)
    expect(tilt()).toBeCloseTo(0, 9)
    settle()

    expect(tilt()).toBeCloseTo(Math.PI / 9, 6)
    // Палец вниз — смотрим сверху, а лицо остаётся на своём месте экрана
    expect(camera.position.y).toBeGreaterThan(FACE_HEIGHT)
    expect(project(0, 0).x).toBeCloseTo(face.x, 6)
    expect(project(0, 0).y).toBeCloseTo(face.y, 6)
  })

  it('stays inside the limits and leaves them at once', () => {
    const { down, move, settle, tilt } = createViewStage()
    down(700, 0)

    move(700, 5000)
    settle()
    expect(tilt()).toBeCloseTo(TILT_MAX, 9)
    move(700, 4991)
    settle()
    expect(tilt()).toBeCloseTo(TILT_MAX - Math.PI / 100, 6)
    move(700, -5000)
    settle()
    expect(tilt()).toBeCloseTo(TILT_MIN, 9)
  })

  it('never goes under the floor, even while the camera moves away', () => {
    const { store, frame, settle, tilt, camera } = createViewStage()
    store.tiltBy(-1)
    settle()
    expect(tilt()).toBeCloseTo(TILT_MIN, 9)

    store.showPlan(VIEW_PLAN.full)
    while (frame()) expect(camera.position.y).toBeGreaterThan(CAMERA_FLOOR_MIN - 1e-9)
    expect(camera.position.y).toBeCloseTo(CAMERA_FLOOR_MIN, 6)

    // От пола камера поднимается первым же движением
    const lowest = tilt()
    store.tiltBy(0.05)
    settle()
    expect(tilt()).toBeCloseTo(lowest + 0.05, 6)
  })
})

describe('CameraController: the zoom', () => {
  it('takes about 0.45 s from plan to plan', () => {
    const { store, frame, frameHeight } = createViewStage()
    store.showPlan(VIEW_PLAN.detail)
    const progress: number[] = []
    for (let i = 0; i < 28; i++) {
      frame()
      progress.push(Math.log(0.76 / frameHeight()) / Math.log(0.76 / 0.34))
    }

    expect(progress[13]).toBeLessThan(0.85)
    expect(progress[27]).toBeGreaterThan(0.94)
    expect(progress.every((value, i) => value >= (progress[i - 1] ?? 0) && value <= 1)).toBe(true)
  })

  it('zooms with a pinch by the ratio of the spreads and keeps the zoom closer than the close plan', () => {
    const stage = createViewStage()
    pinch(stage, [200, 250, 300])
    stage.settle()

    expect(stage.frameHeight()).toBeCloseTo(0.76 / 1.5, 6)
  })

  it.each([
    { name: 'out from the close plan', from: VIEW_PLAN.close, spreads: [300, 290], to: 1.92 },
    { name: 'in from the full plan', from: VIEW_PLAN.full, spreads: [300, 310], to: 0.76 },
    { name: 'out and then back', from: VIEW_PLAN.close, spreads: [300, 200, 240], to: 0.76 },
    { name: 'out with a tremble at the end', from: VIEW_PLAN.close, spreads: [300, 200, 202], to: 1.92 },
  ])('does not get stuck between the plans: $name', ({ from, spreads, to }) => {
    const stage = createViewStage()
    stage.store.showPlan(from)
    stage.settle()

    pinch(stage, spreads)
    stage.settle()

    expect(stage.frameHeight()).toBeCloseTo(to, 6)
  })

  it('goes to the plan after a trackpad pinch in Safari', () => {
    const { store, trackpad, settle, frameHeight } = createViewStage()

    trackpad('gesturestart', 1)
    trackpad('gesturechange', 0.9)
    settle()
    expect(frameHeight()).toBeCloseTo(0.76 / 0.9, 6)
    expect(store.isBetweenPlans).toBe(true)

    trackpad('gestureend', 0.9)
    settle()
    expect(frameHeight()).toBeCloseTo(1.92, 6)
  })

  it('waits for the end of the wheel before it goes to the plan', () => {
    const { store, wheel, frame, settle, frameHeight } = createViewStage()

    for (let i = 0; i < 5; i++) {
      wheel(50)
      for (let j = 0; j < 6; j++) frame()
      expect(store.isBetweenPlans).toBe(true)
    }
    settle()
    expect(frameHeight()).toBeCloseTo(1.92, 6)

    wheel(-50)
    settle()
    expect(frameHeight()).toBeCloseTo(0.76, 6)
  })

  it('stops at the limits', () => {
    const { wheel, settle, frameHeight, store } = createViewStage()

    for (let i = 0; i < 40; i++) wheel(-100)
    settle()
    expect(frameHeight()).toBeCloseTo(0.12, 6)
    expect(store.canZoomIn).toBe(false)
    // Лишние щелчки не копятся: обратно масштаб идёт с первого
    wheel(100)
    settle()
    expect(frameHeight()).toBeCloseTo(0.12 * Math.exp(0.2), 6)

    for (let i = 0; i < 40; i++) wheel(100)
    settle()
    expect(frameHeight()).toBeCloseTo(1.92, 6)
    expect(store.canZoomOut).toBe(false)
  })

  it('goes to the mask and back with a double tap', () => {
    const { store, down, up, settle, clock } = createViewStage()
    const doubleTap = () => {
      clock.time += 1000
      for (let i = 0; i < 2; i++) {
        down(700, 450)
        up()
      }
      settle()
      return store.zoom
    }

    expect(doubleTap()).toBe(0.8)
    expect(doubleTap()).toBe(0)
    store.showPlan(VIEW_PLAN.full)
    settle()
    expect(doubleTap()).toBe(0)
  })

  it('does not turn the mask when the fingers change', () => {
    const { down, move, up, settle, turn } = createViewStage()
    down(500, 450, 1)
    move(540, 450, 1)
    const turned = turn()

    down(900, 450, 2)
    move(1000, 450, 2)
    settle()
    expect(turn()).toBe(turned)
    up(1)
    settle()
    expect(turn()).toBe(turned)
    move(1009, 450, 2)
    // Масштаб уже ближе близкого, и поворот медленнее
    expect(turn() - turned).toBeGreaterThan(0)
    expect(turn() - turned).toBeLessThan(Math.PI / 100)
  })

  it('keeps the shadow map in step with the frame', () => {
    const { store, light, frame } = createViewStage()
    const key = light.root.children.find((child) => child instanceof SpotLight)!
    const spread = () => key.angle * key.shadow.focus
    const steps = [spread()]
    store.showPlan(VIEW_PLAN.full)

    while (frame()) steps.push(spread())

    expect(steps.at(-1)).toBeCloseTo(0.13 + 0.1 * 1.92, 6)
    expect(steps.every((value, i) => i === 0 || (value >= steps[i - 1] && value - steps[i - 1] < 0.02))).toBe(true)
  })
})

describe('CameraController: the view for the figure', () => {
  it.each([
    { width: 1440, height: 900, zoom: 0, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
    { width: 390, height: 844, zoom: -1, insets: { top: 60, right: 0, bottom: 120, left: 0 } },
    { width: 1200, height: 700, zoom: 1.3, insets: { top: 0, right: 0, bottom: 0, left: 300 } },
  ])('knows where the face is on the screen: $width × $height', ({ width, height, zoom, insets }) => {
    const { store, controller, settle, project, turn } = createViewStage({ width, height })
    store.setInsets(insets)
    store.zoomTo(zoom)
    store.turnBy(1)
    store.tiltBy(0.3)
    settle()

    const face = project(0, 0)
    expect(controller.view).toEqual({
      turn: turn(),
      zoom,
      height,
      face: {
        x: expect.closeTo(((face.x + 1) / 2) * width, 6) as unknown,
        y: expect.closeTo(((1 - face.y) / 2) * height, 6) as unknown,
      },
    })
  })
})

describe('CameraController: frames', () => {
  it('gives the same view at 30, 60 and 120 frames per second', () => {
    const views = [30, 60, 120].map((rate) => {
      const { store, frame, down, move, up, clock, turn, tilt, frameHeight } = createViewStage()
      const view: number[] = []
      const run = (seconds: number) => {
        for (let i = 0; i < seconds * rate; i++) frame(1000 / rate)
        view.push(turn(), tilt(), frameHeight())
      }

      store.turnBy(1)
      store.tiltBy(0.4)
      store.showPlan(VIEW_PLAN.detail)
      run(0.2)
      store.showPlan(VIEW_PLAN.full)
      run(0.3)
      down(700, 450)
      clock.time += 20
      move(740, 450)
      up()
      run(0.2)
      return view
    })

    for (const view of views) {
      for (const [i, value] of view.entries()) expect(value).toBeCloseTo(views[1][i], 6)
    }
  })

  it('draws nothing once everything has stopped', () => {
    const stage = createViewStage()
    throwRight(stage)
    stage.wheel(100)
    stage.store.tiltBy(0.3)
    stage.settle()
    const before = stage.drawn()

    for (let i = 0; i < 60; i++) expect(stage.frame()).toBe(false)

    expect(stage.drawn()).toBe(before)
  })

  it('goes straight to the target with reduced motion, also when it is switched on the way', () => {
    const { store, motion, frame, wheel, settle, turn, tilt, frameHeight, ...hands } = createViewStage()
    store.turnBy(1)
    store.showPlan(VIEW_PLAN.detail)
    frame()
    frame()

    motion.matches = true
    frame()
    expect(turn()).toBe(MASK_TURN + 1)
    expect(frameHeight()).toBeCloseTo(0.34, 6)
    expect(frame()).toBe(false)

    hands.down(700, 450)
    frame(16)
    hands.move(790, 540)
    expect(turn()).toBeCloseTo(MASK_TURN + 1 + Math.PI / 10 / 1.8, 9)
    expect(tilt()).toBeCloseTo(Math.PI / 10 / 1.8, 9)
    hands.up()
    settle()
    expect(turn()).toBeCloseTo(MASK_TURN + 1 + Math.PI / 10 / 1.8, 9)

    store.reset()
    wheel(100)
    frame()
    expect(frameHeight()).toBeCloseTo(0.76 * Math.exp(0.2), 6)
    settle()
    expect(frameHeight()).toBeCloseTo(1.92, 6)
  })
})

describe('CameraController: the mask', () => {
  it('keeps the view when the mask changes and returns to the start at once when it is gone', () => {
    const { show, store, settle, frame, turn, tilt, frameHeight, down, move } = createViewStage()
    down(700, 450)
    move(1000, 500)
    store.showPlan(VIEW_PLAN.detail)
    settle()
    const before = [turn(), tilt(), frameHeight()]

    show(true)
    settle()
    expect([turn(), tilt(), frameHeight()]).toEqual(before)

    show(false)
    expect(turn()).toBe(MASK_TURN)
    expect(tilt()).toBeCloseTo(0, 9)
    expect(frameHeight()).toBeCloseTo(0.76, 6)
    expect(frame()).toBe(true)
    expect(frame()).toBe(false)
    // Крутить пока нечего
    move(100, 450)
    expect(turn()).toBe(MASK_TURN)
  })

  it('stops for good', () => {
    const { controller, store, frame, down, move, turn } = createViewStage()
    store.turnBy(1)

    controller.destroy()
    frame()
    down(100, 100)
    move(300, 100)
    store.turnBy(1)

    expect(turn()).toBe(MASK_TURN)
    expect(frame()).toBe(false)
  })
})
