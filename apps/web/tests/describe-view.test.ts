import { describe, expect, it } from 'vitest'

import { describeView } from '#src/components/utils'

const { PI } = Math

describe('describeView', () => {
  it.each([
    [0, 'Facing you'],
    [0.1, 'Facing you'],
    [-PI / 12, 'Turned 15° left'],
    [PI / 4, 'Turned 45° right'],
    [PI, 'Facing away'],
    [-PI, 'Facing away'],
    // Полные обороты не копятся
    [2 * PI, 'Facing you'],
    [-5 * PI, 'Facing away'],
    [(3 * PI) / 2, 'Turned 90° left'],
  ])('calls the turn by %f radians “%s”', (turn, text) => {
    expect(describeView({ turn, tilt: 0, zoom: 0 })[0]).toBe(text)
  })

  it('names the tilt and the zoom', () => {
    expect(describeView({ turn: 0, tilt: 0.05, zoom: -1 }).slice(1)).toEqual(['Eye level', 'Full figure'])
    expect(describeView({ turn: 0, tilt: 0.3, zoom: 0 }).slice(1)).toEqual(['From above', 'Close up'])
    expect(describeView({ turn: 0, tilt: -0.3, zoom: 1.5 }).slice(1)).toEqual(['From below', 'Zoomed in 75%'])
  })
})
