import { DirectionalLight, SpotLight } from 'three'
import type { Light } from 'three'
import { expect, it } from 'vitest'

import { LightView } from '#src/views/light'

const createLight = ({ isTouch = false } = {}) => {
  const view = new LightView({
    matchMedia: (query) => ({ matches: isTouch && query.includes('coarse') }) as MediaQueryList,
  })
  const find = <T extends Light>(type: new () => T): T => view.root.children.find((child) => child instanceof type) as T
  return { view, key: find(SpotLight), fill: find(DirectionalLight) }
}

it('moves the lamp and the shadow with the frame', () => {
  const { view, key } = createLight()

  view.setFrame({ isPortrait: false, height: 0.76 })
  const wide = key.position.toArray()
  expect(key.angle * key.shadow.focus).toBeCloseTo(0.206, 6)

  view.setFrame({ isPortrait: true, height: 1.12 })
  expect(key.position.toArray()).not.toEqual(wide)
  expect(key.angle * key.shadow.focus).toBeCloseTo(0.242, 6)
})

it('keeps the direction of the light at any height of the face', () => {
  const { view, key, fill } = createLight()
  view.setFrame({ isPortrait: false, height: 0.76 })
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

it('takes a smaller shadow map on a touch screen', () => {
  expect(createLight().key.shadow.mapSize.x).toBe(4096)
  expect(createLight({ isTouch: true }).key.shadow.mapSize.x).toBe(2048)
})
