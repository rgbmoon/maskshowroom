import { configure } from 'mobx'
import { describe, expect, it } from 'vitest'

import { ViewStore } from '#src/stores/view'
import { MASK_TURN, TILT_MAX, TILT_MIN, VIEW_PLAN, ZOOM_MAX, ZOOM_MIN } from '#src/stores/view-constants'

configure({ enforceActions: 'always' })

describe('ViewStore', () => {
  it('steps from the full plan to the limit and back without stops between the full and the close plan', () => {
    const store = new ViewStore()
    store.showPlan(VIEW_PLAN.full)
    expect(store).toMatchObject({ canZoomIn: true, canZoomOut: false })

    const walk = (step: () => void) =>
      Array.from({ length: 5 }, () => {
        step()
        return [store.zoom, store.plan]
      })

    expect(walk(() => store.zoomIn())).toEqual([
      [0, 'close'],
      [0.5, 'detail'],
      [1, 'detail'],
      [1.5, 'detail'],
      [2, 'detail'],
    ])
    expect(store).toMatchObject({ canZoomIn: false, canZoomOut: true })
    store.zoomIn()
    expect(store.zoom).toBe(ZOOM_MAX)

    store.zoomTo(0.3)
    expect(walk(() => store.zoomOut()).slice(0, 3)).toEqual([
      [0, 'close'],
      [-1, 'full'],
      [-1, 'full'],
    ])
  })

  it('keeps any zoom inside the limits', () => {
    const store = new ViewStore()

    store.zoomTo(9)
    expect(store.zoom).toBe(ZOOM_MAX)
    store.zoomTo(-9)
    expect(store.zoom).toBe(ZOOM_MIN)
  })

  it('keeps the tilt inside the limits and leaves them at once', () => {
    const store = new ViewStore()

    store.tiltBy(5)
    expect(store.tilt).toBe(TILT_MAX)
    store.tiltBy(-5)
    expect(store.tilt).toBe(TILT_MIN)

    // Камера отошла, и пол стал ближе: шаг вверх считается от него
    store.reportTiltMin(-0.25)
    store.tiltBy(0.1)
    expect(store.tilt).toBeCloseTo(-0.15, 9)
    store.tiltBy(-1)
    expect(store.tilt).toBe(-0.25)
  })

  it.each([
    { by: 1, turns: 0 },
    { by: 3.5, turns: 1 },
    { by: -3.5, turns: -1 },
    { by: 4 * Math.PI + 1, turns: 2 },
  ])('resets the turn by the shortest way after $by', ({ by, turns }) => {
    const store = new ViewStore()
    store.turnBy(by)
    store.tiltBy(0.2)
    store.zoomTo(1.5)

    store.reset()

    expect(store.turn).toBeCloseTo(MASK_TURN + turns * 2 * Math.PI, 9)
    expect(store).toMatchObject({ tilt: 0, zoom: 0, plan: VIEW_PLAN.close })
  })
})
