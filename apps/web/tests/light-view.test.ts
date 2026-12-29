import { DirectionalLight, SpotLight } from 'three'
import type { Light } from 'three'
import { expect, it } from 'vitest'

import { KEY_LIGHT_FLOOR_MIN } from '#src/views/constants'
import { LightView } from '#src/views/light'

const createLight = ({ isTouchDevice = false } = {}) => {
  const view = new LightView(isTouchDevice)
  const find = <T extends Light>(type: new () => T): T => view.root.children.find((child) => child instanceof type) as T
  return { view, key: find(SpotLight), fill: find(DirectionalLight) }
}

it('moves the lamp and the shadow with the frame', () => {
  const { view, key } = createLight()

  view.setFrame({ isPortrait: false, height: 0.76, fullShare: 0 })
  const wide = key.position.toArray()
  expect(key.angle * key.shadow.focus).toBeCloseTo(0.206, 6)

  view.setFrame({ isPortrait: true, height: 1.12, fullShare: 0 })
  expect(key.position.toArray()).not.toEqual(wide)
  expect(key.angle * key.shadow.focus).toBeCloseTo(0.242, 6)
})

it('keeps the direction of the light at any height of the face', () => {
  const { view, key, fill } = createLight()
  view.setFrame({ isPortrait: false, height: 0.76, fullShare: 0 })
  const directions = () => {
    view.root.updateMatrixWorld(true)
    return [key, fill].map((light) =>
      light
        .getWorldPosition(light.position.clone())
        .sub(light.target.getWorldPosition(light.position.clone()))
        .toArray()
    )
  }
  const before = directions()

  view.root.position.y = 1.4

  for (const [i, direction] of directions().entries()) {
    for (const [axis, value] of direction.entries()) expect(value).toBeCloseTo(before[i][axis], 6)
  }
})

it('opens the lamp wider and aims it lower when the whole figure is in the frame', () => {
  const { view, key } = createLight()
  view.setFrame({ isPortrait: false, height: 0.76, fullShare: 0 })
  const close = { angle: key.angle, aim: key.target.position.y }

  view.setFrame({ isPortrait: false, height: 1.92, fullShare: 1 })

  expect(key.angle).toBeGreaterThan(close.angle)
  expect(key.target.position.y).toBeLessThan(close.aim)
  // Охват тени от ширины конуса не зависит
  expect(key.angle * key.shadow.focus).toBeCloseTo(0.322, 6)
})

it.each([true, false])('never puts the lamp under the floor, portrait: %s', (isPortrait) => {
  const { view, key } = createLight()
  view.root.position.y = 0.8

  view.setFrame({ isPortrait, height: 1, fullShare: 0 })

  expect(view.root.position.y + key.position.y).toBeCloseTo(KEY_LIGHT_FLOOR_MIN, 9)
})

it('takes a smaller shadow map on a touch screen', () => {
  expect(createLight().key.shadow.mapSize.x).toBe(4096)
  expect(createLight({ isTouchDevice: true }).key.shadow.mapSize.x).toBe(2048)
})

it('lights a snapshot from its own side and then puts the lamp back', () => {
  const { view, key } = createLight()
  view.root.position.y = 1.4
  view.setFrame({ isPortrait: true, height: 1.12, fullShare: 0.5 })
  const look = () => [view.root.position.y, ...key.position, ...key.target.position, key.angle, key.shadow.focus]
  const before = look()
  const lamp = { faceHeight: 1.5, position: [-1, -0.5, 4], target: [0, 0.1, -0.3], frameHeight: 0.56 } as const

  expect(view.whileLit(lamp, look).slice(0, 7)).toEqual([1.5, -1, -0.5, 4, 0, 0.1, -0.3])
  expect(look()).toEqual(before)

  const fail = () => {
    throw new Error('no picture')
  }
  expect(() => view.whileLit(lamp, fail)).toThrow('no picture')
  expect(look()).toEqual(before)
})

it('makes the shadow map smaller with the same softness on the screen, but not for a snapshot', () => {
  const { view, key } = createLight({ isTouchDevice: true })
  const shadow = () => ({ size: key.shadow.mapSize.x, softness: key.shadow.radius / key.shadow.mapSize.x })
  const full = shadow()

  view.setShadowShare(0.5)

  expect(shadow()).toEqual({ size: 1024, softness: full.softness })
  const lamp = { faceHeight: 1.5, position: [-1, -0.5, 4], target: [0, 0.1, -0.3], frameHeight: 0.56 } as const
  expect(view.whileLit(lamp, shadow)).toEqual(full)
  expect(shadow().size).toBe(1024)
})
