import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { BufferGeometry, Object3D, SkinnedMesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FIGURE_RIG } from '#src/assets/figure/rig'
import { FACE_HEIGHT } from '#src/controllers/constants'
import { ROOM, SHADOW_LAYER } from '#src/views/constants'
import { FigureView } from '#src/views/figure'

import { createFigure, loadFigure, offsetsOf } from './fixtures/figure'

const meshOf = (root: Object3D, name: string) => root.getObjectByName(name) as Mesh<never, MeshStandardMaterial>
const placeOf = (node: Object3D) => node.getWorldPosition(new Vector3())

/** Габариты меша так, как его ставят кости. */
const boundsOf = (view: FigureView, name: string): Box3 => {
  view.root.updateMatrixWorld(true)
  const mesh = view.root.getObjectByName(name) as SkinnedMesh
  const bounds = new Box3()
  const point = new Vector3()
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    bounds.expandByPoint(mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld))
  }
  return bounds
}

describe('the models of the site', () => {
  beforeEach(() => {
    vi.stubGlobal('self', globalThis)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(['figure', 'figure-lite'] as const)('stands on the floor with the face in place: %s', async (name) => {
    const view = new FigureView()
    view.setModel(await loadFigure(name), FIGURE_RIG)

    for (const part of ['body', 'bodyShadow']) {
      expect(Math.abs(boundsOf(view, part).min.y)).toBeLessThan(0.006)
    }
    const skull = boundsOf(view, 'skull')
    expect(skull.max.y).toBeCloseTo(FACE_HEIGHT + 0.12, 1)
    // Голова за маской, а не перед ней
    expect(skull.max.z).toBeLessThan(0.03)

    const face = placeOf(view.face)
    expect(face.x).toBeCloseTo(0, 6)
    expect(face.y).toBeCloseTo(FACE_HEIGHT, 4)
    expect(face.z).toBeCloseTo(0, 6)
  })
})

it('does not sink into the corner of the room at any turn', async () => {
  vi.stubGlobal('self', globalThis)
  const view = new FigureView()
  view.setModel(await loadFigure('figure'), FIGURE_RIG)
  vi.unstubAllGlobals()
  view.root.updateMatrixWorld(true)
  const body = view.root.getObjectByName('body') as SkinnedMesh
  const { wallZ, cornerRadius } = ROOM
  const point = new Vector3()

  let depth = 0
  for (let i = 0; i < body.geometry.attributes.position.count; i++) {
    body.getVertexPosition(i, point)
    // При самом невыгодном повороте точка смотрит прямо на стену
    const past = Math.hypot(point.x, point.z) + wallZ + cornerRadius
    expect(past).toBeLessThan(cornerRadius)
    if (past > 0) depth = Math.max(depth, cornerRadius - Math.sqrt(cornerRadius ** 2 - past ** 2) - point.y)
  }
  expect(depth).toBeLessThan(0.002)
})

describe('FigureView', () => {
  it('casts the shadow with the light copies only', () => {
    const view = new FigureView()
    view.setModel(createFigure(), FIGURE_RIG)

    for (const name of ['body', 'skull', 'cord']) {
      const { castShadow, receiveShadow, layers } = meshOf(view.root, name)
      expect([castShadow, receiveShadow, layers.isEnabled(0)]).toEqual([false, true, true])
    }
    for (const name of ['bodyShadow', 'skullShadow', 'cordShadow']) {
      const { castShadow, layers } = meshOf(view.root, name)
      expect([castShadow, layers.isEnabled(0), layers.isEnabled(SHADOW_LAYER)]).toEqual([true, false, true])
    }
  })

  it('appears with the first mask and stays without it, only the cord goes away', () => {
    const view = new FigureView()
    view.setModel(createFigure(), FIGURE_RIG)
    expect(meshOf(view.root, 'body').visible).toBe(false)
    expect(meshOf(view.root, 'bodyShadow').visible).toBe(false)
    expect(view.soles).toEqual([])

    view.setMasked(true)
    expect(meshOf(view.root, 'body').visible).toBe(true)
    expect(meshOf(view.root, 'cord').visible).toBe(true)
    expect(view.soles).toHaveLength(2)

    view.setMasked(false)
    expect(meshOf(view.root, 'body').visible).toBe(true)
    expect(meshOf(view.root, 'cord').visible).toBe(false)
    expect(meshOf(view.root, 'cordShadow').visible).toBe(false)
  })

  it('takes the color set before and after the model, and leaves the mask alone', () => {
    const view = new FigureView()
    const mask = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: '#ffffff' }))
    view.face.add(mask)

    view.setColor('#804020')
    view.setModel(createFigure(), FIGURE_RIG)
    expect(meshOf(view.root, 'body').material.color.getHexString()).toBe('804020')

    view.setColor('#205080')
    for (const name of ['body', 'skull', 'cord']) {
      expect(meshOf(view.root, name).material.color.getHexString()).toBe('205080')
    }
    expect(mask.material.color.getHexString()).toBe('ffffff')
  })

  it('does not hide the mask that is on before the figure appears', () => {
    const view = new FigureView()
    const mask = new Mesh()
    view.face.add(mask)

    view.setModel(createFigure(), FIGURE_RIG)

    let node: Object3D | null = mask
    for (; node; node = node.parent) expect(node.visible).toBe(true)
  })

  it('carries the mask with the head', () => {
    const view = new FigureView()
    view.setModel(createFigure(), FIGURE_RIG)
    const before = placeOf(view.face)

    view.setOffsets(offsetsOf({ drop: 0.05 }))

    expect(placeOf(view.face).y).toBeCloseTo(before.y - 0.05, 6)
  })

  it('stands still for a picture and moves on from the same place, even when the picture fails', () => {
    const view = new FigureView()
    view.setModel(createFigure(), FIGURE_RIG)
    const still = placeOf(view.face)
    view.setOffsets(offsetsOf({ drop: 0.05, chest: 0.3 }))
    const moved = placeOf(view.face)

    expect(view.whileStill(() => placeOf(view.face))).toEqual(still)
    expect(placeOf(view.face)).toEqual(moved)

    const fail = () => {
      throw new Error('no picture')
    }
    expect(() => view.whileStill(fail)).toThrow('no picture')
    expect(placeOf(view.face)).toEqual(moved)
  })

  it('refuses a model without a bone and keeps the previous one', () => {
    const view = new FigureView()
    const [model, broken] = [createFigure(), createFigure()]
    view.setModel(model, FIGURE_RIG)
    broken.getObjectByName('footL')!.name = 'other'

    expect(() => view.setModel(broken, FIGURE_RIG)).toThrow('no bone footL')

    expect(model.parent).toBe(view.root)
  })

  it('frees its own memory and not the memory of the mask', () => {
    const view = new FigureView()
    const model = createFigure()
    const mask = new Mesh()
    const [own, foreign] = [vi.fn(), vi.fn()]
    let count = 0
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return
      const { geometry, material } = node as Mesh<BufferGeometry, MeshStandardMaterial>
      geometry.addEventListener('dispose', own)
      material.addEventListener('dispose', own)
      count += 2
    })
    mask.geometry.addEventListener('dispose', foreign)
    view.setModel(model, FIGURE_RIG)
    view.face.add(mask)

    view.destroy()

    expect(own).toHaveBeenCalledTimes(count)
    expect(foreign).not.toHaveBeenCalled()
    expect(model.parent).toBeNull()
  })
})
