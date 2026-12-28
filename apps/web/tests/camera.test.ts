import { Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'

import { FRAMED_BOX } from '#src/scenes/constants'
import { ShowroomScene } from '#src/scenes/showroom'
import { MaskView } from '#src/views/mask'

const createScene = () => {
  const mask = { mount: () => {}, destroy: () => {} } as unknown as ConstructorParameters<typeof ShowroomScene>[0]
  return new ShowroomScene(mask, new MaskView())
}

it.each([
  { name: 'phone, portrait', width: 390, height: 844 },
  { name: 'phone, landscape', width: 844, height: 390 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'desktop', width: 1920, height: 1080 },
])('keeps the whole mask in the frame with a margin: $name', ({ width, height }) => {
  const stage = createScene()
  expect(stage.scene).toBeInstanceOf(Scene)
  stage.resize(width, height)
  stage.camera.updateMatrixWorld()

  const { width: w, height: h, depth, centerY } = FRAMED_BOX
  const corners = [-1, 1].flatMap((x) =>
    [-1, 1].flatMap((y) => [0, depth].map((z) => new Vector3((x * w) / 2, centerY + (y * h) / 2, z)))
  )
  const reach = Math.max(
    ...corners.map((corner) => corner.project(stage.camera)).flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)])
  )

  // Запас есть, но маска не теряется в кадре
  expect(reach).toBeLessThan(0.85)
  expect(reach).toBeGreaterThan(0.7)
})
