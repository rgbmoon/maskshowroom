import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { MaskView } from '#src/views/mask'
import { placeOnFace } from '#src/views/utils'
import { DEFAULT_MASK_FIT } from '@maskshowroom/contracts/constants'

const NO_FIT = DEFAULT_MASK_FIT

/** Модель-коробка с заданными габаритами. */
const createBox = (min: [number, number, number], max: [number, number, number]) => {
  const [low, high] = [new Vector3(...min), new Vector3(...max)]
  const { x, y, z } = high.clone().sub(low)
  const mesh = new Mesh(new BoxGeometry(x, y, z), new MeshBasicMaterial())
  mesh.position.copy(low.add(high).multiplyScalar(0.5))
  return new Group().add(mesh)
}

const boundsOf = (view: MaskView) => {
  view.root.updateMatrixWorld(true)
  const { min, max } = new Box3().setFromObject(view.root, true)
  return { min: min.toArray(), max: max.toArray() }
}

const expectBounds = (view: MaskView, min: number[], max: number[]) => {
  const bounds = boundsOf(view)
  for (let i = 0; i < 3; i++) {
    expect(bounds.min[i]).toBeCloseTo(min[i], 6)
    expect(bounds.max[i]).toBeCloseTo(max[i], 6)
  }
}

describe('placeOnFace', () => {
  it.each([
    // Ширина достигает 0,26 м раньше, чем высота — 0,24 м
    { name: 'wide', max: [2.6, 1.2, 1], scale: 0.1 },
    { name: 'tall', max: [1.3, 2.4, 1], scale: 0.1 },
    { name: 'flat from the side', max: [0, 2.4, 1], scale: 0.1 },
    { name: 'flat from above', max: [2.6, 0, 1], scale: 0.1 },
  ])('fits a mask that is $name', ({ max, scale }) => {
    expect(placeOnFace({ min: [0, 0, 0], max: max as [number, number, number] }).scale).toBeCloseTo(scale, 10)
  })

  it('leaves an empty model as it is', () => {
    const empty = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] } as const

    expect(placeOnFace(empty)).toEqual({ scale: 1, position: [0, 0, 0] })
  })
})

describe('MaskView', () => {
  it('centers the mask on the face, 20 mm below the eyes, with its back on the face', () => {
    const view = new MaskView()

    view.setModel(createBox([10, -5, 3], [36, 7, 13]))

    // 26 × 12 × 10 единиц, масштаб 0,01
    expectBounds(view, [-0.13, -0.08, 0], [0.13, 0.04, 0.1])
  })

  it('applies the corrections over the automatic placement', () => {
    const view = new MaskView()
    view.setModel(createBox([0, 0, 0], [26, 12, 10]))

    view.setFit({ ...NO_FIT, scale: 2 })
    expectBounds(view, [-0.26, -0.16, 0], [0.26, 0.08, 0.2])

    view.setFit({ ...NO_FIT, offset: [10, -20, 30] })
    expectBounds(view, [-0.12, -0.1, 0.03], [0.14, 0.02, 0.13])

    // Четверть оборота вокруг оси взгляда, против часовой стрелки для зрителя: верх уходит влево
    view.setFit({ ...NO_FIT, rotation: [0, 0, 90] })
    expectBounds(view, [-0.04, -0.13, 0], [0.08, 0.13, 0.1])

    view.setFit(NO_FIT)
    expectBounds(view, [-0.13, -0.08, 0], [0.13, 0.04, 0.1])
  })

  it('does not depend on where the scene puts the face', () => {
    const view = new MaskView()
    view.root.position.set(1, 2, 3)
    view.root.scale.setScalar(5)
    new Group().add(view.root)

    view.setModel(createBox([0, 0, 0], [26, 12, 10]))
    view.root.position.set(0, 0, 0)
    view.root.scale.setScalar(1)

    expectBounds(view, [-0.13, -0.08, 0], [0.13, 0.04, 0.1])
  })
})
