import { Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'

import { RoomView } from '#src/views/room'

const cast = (from: [number, number, number], to: [number, number, number]) => {
  const { root } = new RoomView()
  root.updateMatrixWorld()
  const origin = new Vector3(...from)
  const [hit] = new Raycaster(origin, new Vector3(...to).sub(origin).normalize()).intersectObject(root)
  return hit
}

it('stands on the floor at zero with the wall 0.8 m behind the mask', () => {
  expect(cast([0, 1, 1], [0, 0, 1]).point.y).toBeCloseTo(0, 6)
  expect(cast([0, 2, 1], [0, 2, 0]).point.z).toBeCloseTo(-0.8, 6)
})

it('joins the floor and the wall with a curve of 0.5 m', () => {
  // Центр скругления: до поверхности во все стороны одинаково
  for (const angle of [0, 0.5, 1, Math.PI / 2]) {
    const { distance } = cast([0, 0.5, -0.3], [0, 0.5 - Math.sin(angle), -0.3 - Math.cos(angle)])
    expect(distance).toBeCloseTo(0.5, 2)
  }
})

it('leans the normals of the floor to the viewer and changes them without a seam', () => {
  const { position, normal } = new RoomView().root.geometry.attributes
  expect(normal.getZ(0)).toBeGreaterThan(0.5)
  expect(position.getY(0)).toBe(0)

  const direction = new Vector3()
  const previous = new Vector3()
  for (let i = 0; i < normal.count; i += 2) {
    direction.fromBufferAttribute(normal, i)
    expect(direction.length()).toBeCloseTo(1, 6)
    if (i > 0) expect(direction.angleTo(previous)).toBeLessThan(0.05)
    previous.copy(direction)
  }
  expect(direction.toArray()).toEqual([0, 0, 1])
})
