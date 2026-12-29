import {
  Bone,
  Box3,
  BoxGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Layers,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  Vector3,
} from 'three'
import { describe, expect, it, vi } from 'vitest'

import { SHADOW_LAYER } from '#src/views/constants'
import { MaskView } from '#src/views/mask'
import { placeOnFace } from '#src/views/utils'
import { DEFAULT_MASK_FIT, SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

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

  it('applies the scale and the offset over the automatic placement', () => {
    const view = new MaskView()
    view.setModel(createBox([0, 0, 0], [26, 12, 10]))

    view.setFit({ ...NO_FIT, scale: 2 })
    expectBounds(view, [-0.26, -0.16, 0], [0.26, 0.08, 0.2])

    view.setFit({ ...NO_FIT, offset: [10, -20, 30] })
    expectBounds(view, [-0.12, -0.1, 0.03], [0.14, 0.02, 0.13])

    view.setFit(NO_FIT)
    expectBounds(view, [-0.13, -0.08, 0], [0.13, 0.04, 0.1])
  })

  it('puts the back of a mask exported backwards on the face', () => {
    const view = new MaskView()
    // Нос, узкая часть, смотрит назад: после разворота он должен оказаться впереди
    const model = createBox([-13, -6, 0], [13, 6, 4])
    const nose = createBox([-1, -1, -6], [1, 1, 0])
    model.add(nose)

    view.setModel(model, { ...NO_FIT, rotation: [0, 180, 0] })

    expectBounds(view, [-0.13, -0.08, 0], [0.13, 0.04, 0.1])
    const { min, max } = new Box3().setFromObject(nose, true)
    expect(min.z).toBeCloseTo(0.04, 6)
    expect(max.z).toBeCloseTo(0.1, 6)
  })

  it('fits a wide mask turned on its side by the turned size', () => {
    const view = new MaskView()

    view.setModel(createBox([0, 0, 0], [24, 12, 10]), { ...NO_FIT, rotation: [0, 0, 90] })

    // 12 × 24 × 10 после поворота: масштаб 0,01 по высоте, а не по ширине
    expectBounds(view, [-0.06, -0.14, 0], [0.06, 0.1, 0.1])
  })

  it('turns a mask with a skeleton before the fitting too', () => {
    const geometry = new BoxGeometry(24, 12, 10)
    const { count } = geometry.attributes.position
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4))
    geometry.setAttribute(
      'skinWeight',
      new Float32BufferAttribute(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 4)
    )
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial())
    const bone = new Bone()
    mesh.bind(new Skeleton([bone]))
    const view = new MaskView()

    // Кости стоят раньше меша: к его очереди они уже повёрнуты, а сам он ещё нет
    view.setModel(new Group().add(bone, mesh))
    view.setFit({ ...NO_FIT, rotation: [0, 0, 90] })

    expectBounds(view, [-0.06, -0.14, 0], [0.06, 0.1, 0.1])
  })

  it('gives the same result whatever is set first', () => {
    const fit = { scale: 2, offset: [10, 0, 0], rotation: [0, 0, 90] } as const
    const createModel = () => createBox([0, 0, 0], [24, 12, 10])
    const [modelFirst, fitFirst, together] = [new MaskView(), new MaskView(), new MaskView()]

    modelFirst.setModel(createModel())
    modelFirst.setFit(fit)
    fitFirst.setFit(fit)
    fitFirst.setModel(createModel())
    together.setModel(createBox([0, 0, 0], [1, 1, 1]))
    together.setModel(createModel(), fit)

    for (const view of [modelFirst, fitFirst, together]) expectBounds(view, [-0.11, -0.28, 0], [0.13, 0.2, 0.2])
  })

  it('measures the model again only when it is turned', () => {
    const view = new MaskView()
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
    view.setModel(mesh)
    const measure = vi.spyOn(mesh, 'getVertexPosition')

    view.setFit({ scale: 2, offset: [1, 2, 3], rotation: [0, 0, 0] })
    expect(measure).not.toHaveBeenCalled()

    view.setFit({ scale: 2, offset: [1, 2, 3], rotation: [0, 5, 0] })
    expect(measure).toHaveBeenCalled()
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

  it('casts and receives shadows', () => {
    const view = new MaskView()
    const model = createBox([0, 0, 0], [1, 1, 1])

    view.setModel(model)

    const mesh = model.children[0]
    expect(mesh).toMatchObject({ castShadow: true, receiveShadow: true })

    const freed = vi.fn()
    mesh.customDepthMaterial?.addEventListener('dispose', freed)
    view.setModel(null)
    expect(freed).toHaveBeenCalledOnce()
  })

  it('adds the shared reflections to every mask and never frees them', () => {
    const view = new MaskView()
    const createLit = () => new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    const [first, second, unlit] = [createLit(), createLit(), new Mesh(new BoxGeometry(), new MeshBasicMaterial())]
    const [reflections, next] = [new Texture(), new Texture()]
    const freed = vi.fn()
    reflections.addEventListener('dispose', freed)

    view.setReflections(reflections)
    view.setModel(first)
    expect(first.material.envMap).toBe(reflections)

    view.setModel(second)
    expect(second.material.envMap).toBe(reflections)
    expect(freed).not.toHaveBeenCalled()

    view.setReflections(next)
    expect(second.material.envMap).toBe(next)

    view.setModel(unlit)
    expect(unlit.material.envMap).toBeNull()
  })
})

describe('MaskView with a copy for the shadow', () => {
  /** Маска 26 × 12 × 10 и копия, которая заметно больше: так видно, кого из них измеряют. */
  const createPair = () => {
    const model = createBox([0, 0, 0], [26, 12, 10])
    const copy = new Mesh(new BoxGeometry(60, 60, 60), new MeshStandardMaterial())
    copy.name = SHADOW_NODE_NAME
    model.add(copy)
    return { model, copy, mask: model.children[0] as Mesh }
  }

  it('casts the shadow with the copy only and shows the mask only', () => {
    const view = new MaskView()
    const { model, copy, mask } = createPair()

    view.setModel(model)

    expect(mask).toMatchObject({ castShadow: false, receiveShadow: true })
    expect(copy).toMatchObject({ castShadow: true, receiveShadow: false })
    // Обычная камера видит нулевой слой, лампа — ещё и слой тени
    const [camera, lamp] = [new Layers(), new Layers()]
    lamp.enable(SHADOW_LAYER)
    expect([mask, copy].map(({ layers }) => layers.test(camera))).toEqual([true, false])
    expect(copy.layers.test(lamp)).toBe(true)
    // Тень бросают обе стороны: у маски без толщины обратных граней нет
    expect(copy.material.shadowSide).toBe(DoubleSide)
  })

  it('fits the mask by its own size and keeps the copy in its place', () => {
    const view = new MaskView()
    const { model, copy, mask } = createPair()
    const place = () => {
      view.root.updateMatrixWorld(true)
      return [mask, copy].map((mesh) => new Box3().setFromObject(mesh, true).getSize(new Vector3()).x)
    }

    view.setModel(model)
    expect(place()).toEqual([expect.closeTo(0.26, 6), expect.closeTo(0.6, 6)])

    view.setFit({ ...NO_FIT, rotation: [0, 0, 90] })
    // 12 × 26 × 10 после поворота: масштаб задаёт высота
    expect(place()).toEqual([expect.closeTo((0.24 * 12) / 26, 6), expect.closeTo((0.24 * 60) / 26, 6)])
    expect(copy.parent).toBe(model)
  })

  it('frees the copy together with the mask', () => {
    const view = new MaskView()
    const { model, copy } = createPair()
    view.setModel(model)
    const freed = vi.fn()
    for (const resource of [copy.geometry, copy.material, copy.customDepthMaterial!]) {
      resource.addEventListener('dispose', freed)
    }

    view.setModel(null)

    expect(freed).toHaveBeenCalledTimes(3)
  })
})
