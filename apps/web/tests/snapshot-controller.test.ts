import { configure } from 'mobx'
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, SpotLight, Texture, Vector3 } from 'three'
import type { Object3D, PerspectiveCamera } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FIGURE_RIG } from '#src/assets/figure/rig'
import { FACE_HEIGHT } from '#src/controllers/constants'
import { SnapshotController } from '#src/controllers/snapshot'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { SnapshotSource } from '#src/engine/types'
import { MaskStore } from '#src/stores/mask'
import { SnapshotStore } from '#src/stores/snapshot'
import type { MaskContent } from '#src/stores/types'
import { MASK_TURN } from '#src/stores/view-constants'
import { FigureView } from '#src/views/figure'
import { LightView } from '#src/views/light'
import { MaskView } from '#src/views/mask'
import { ADMIN_SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

import { createFigure, offsetsOf } from './fixtures/figure'

configure({ enforceActions: 'always' })

const { model, lightModel, fit, roomColor } = ADMIN_SHOWROOM_FIXTURE
const FULL: MaskContent = { model, fit, roomColor }
const LIGHT: MaskContent = { model: lightModel!, fit, roomColor }

const settle = () => new Promise((resolve) => setImmediate(resolve))

const createModel = (name: string) => {
  const mesh = new Mesh(new BoxGeometry(2, 1, 1), new MeshStandardMaterial())
  mesh.name = name
  return mesh
}

/** Сцена, на которой посетитель всё сдвинул: фигура повернулась и качнулась, маску двигают ползунком. */
const setup = ({ hasFigure = true } = {}) => {
  const [mask, store, scene, turntable] = [
    new MaskStore({ get: () => new Promise(() => {}) }),
    new SnapshotStore(),
    new Scene(),
    new Group(),
  ]
  const [maskView, figure, light] = [new MaskView(), new FigureView(), new LightView(false)]
  const wall = new Mesh()
  wall.name = 'wall'
  light.root.position.y = FACE_HEIGHT
  light.setFrame({ isPortrait: false, height: 0.76, fullShare: 0 })
  if (hasFigure) figure.setModel(createFigure(), FIGURE_RIG)
  else figure.face.position.y = FACE_HEIGHT
  figure.setMasked(true)
  figure.setOffsets(offsetsOf({ hips: 0.4, nod: 0.2, drop: 0.05 }))
  figure.face.add(maskView.root)
  turntable.rotation.y = 2
  turntable.add(figure.root)
  scene.add(turntable, light.root, wall)

  const loads: { url: string; signal: AbortSignal; resolve: (model: Object3D) => void; reject: (e: Error) => void }[] =
    []
  const loader = {
    load: ({ url }: { url: string }, { signal }: { signal: AbortSignal }) =>
      new Promise<Object3D>((resolve, reject) => loads.push({ url, signal, resolve, reject })),
  }
  const reflections = { bake: vi.fn(() => new Texture()) }

  /** Всё, что видно на сцене и как она стоит. */
  const look = () => {
    scene.updateMatrixWorld()
    const meshes: Mesh[] = []
    scene.traverseVisible((node) => {
      if (node instanceof Mesh) meshes.push(node as Mesh)
    })
    const lamp = light.root.children.find((node) => node instanceof SpotLight)!
    return {
      meshes: meshes.map(({ name }) => name).sort(),
      turn: turntable.rotation.y,
      face: figure.face.getWorldPosition(new Vector3()).toArray(),
      mask: new Box3().setFromObject(maskView.root).getCenter(new Vector3()).toArray(),
      lamp: [...lamp.getWorldPosition(new Vector3()).toArray(), lamp.angle, lamp.shadow.focus],
    }
  }
  const shots: (ReturnType<typeof look> & { camera: Vector3; fov: number; side: number; box: Box3 })[] = []
  const files: ((file: Blob) => void)[] = []
  const shoot = vi.fn<SnapshotSource['shoot']>((_scene, camera, { side }) => {
    const { position, fov } = camera as PerspectiveCamera
    const shown = [...scene.getObjectsByProperty('name', 'full'), ...scene.getObjectsByProperty('name', 'light')]
    const [subject] = shown.filter((node) => {
      let isVisible = true
      node.traverseAncestors((parent) => (isVisible &&= parent.visible))
      return isVisible
    })
    shots.push({ ...look(), camera: position.clone(), fov, side, box: new Box3().setFromObject(subject) })
    return new Promise((resolve) => files.push(resolve))
  })

  const ticker = { invalidate: vi.fn() }
  const controller = new SnapshotController(store, mask, loader, maskView, figure, light, { turntable }, ticker)
  controller.mount(scene, reflections, { shoot })

  /** Маска показалась на сцене. */
  const show = (content: MaskContent, name: string) => {
    mask.preview(content)
    maskView.setModel(createModel(name), content.fit)
    mask.reportReady(mask.showroom!)
  }
  const abort = new AbortController()
  const take = (content = FULL) => store.take(content, abort.signal)
  return { mask, maskView, store, show, take, abort, loads, look, shots, files, shoot, reflections, controller, ticker }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SnapshotController', () => {
  it('waits for the mask, then takes it on the figure and alone', async () => {
    const { mask, show, take, shots, files, loads } = setup()
    mask.preview(FULL)
    const taking = take()
    await settle()
    expect(shots).toHaveLength(0)

    show(FULL, 'full')
    await settle()
    const pictures = { preview: new Blob(['jpeg']), cutout: new Blob(['png']) }
    files[1](pictures.cutout)
    files[0](pictures.preview)

    expect(await taking).toEqual({ pictures })
    expect(loads).toHaveLength(0)
    const [preview, cutout] = shots
    expect(preview.meshes).toEqual(
      ['body', 'cord', 'cordShadow', 'bodyShadow', 'full', 'skull', 'skullShadow', 'wall'].sort()
    )
    expect(cutout.meshes).toEqual(['full'])
    expect([preview.side, cutout.side]).toEqual([512, 256])
  })

  it('always frames the same stance from the point of the face', async () => {
    const { show, take, shots } = setup()
    show(FULL, 'full')
    void take()
    await settle()

    const [preview, cutout] = shots
    expect(preview.turn).toBe(MASK_TURN)
    const [x, y, z] = preview.face
    expect(preview.camera.x).toBeCloseTo(x, 9)
    expect(preview.camera.y).toBeCloseTo(y - 0.031, 9)
    expect(2 * (preview.camera.z - z) * Math.tan((preview.fov * Math.PI) / 360)).toBeCloseTo(0.56, 9)
    // Лампа — для лица на 1.616 м — сдвинута вместе с ним
    expect(preview.lamp[0]).toBeCloseTo(-1.75, 9)
    expect(preview.lamp[1] - y).toBeCloseTo(0.6 - 1.616, 9)
    expect(cutout.lamp).toEqual(preview.lamp)

    const [size, center] = [cutout.box.getSize(new Vector3()), cutout.box.getCenter(new Vector3())]
    expect(cutout.camera.x).toBeCloseTo(center.x, 9)
    expect(cutout.camera.y).toBeCloseTo(center.y, 9)
    const height = 2 * (cutout.camera.z - center.z) * Math.tan((cutout.fov * Math.PI) / 360)
    expect(height).toBeCloseTo(Math.max(size.x, size.y) * 1.22, 9)
  })

  it('puts the stage back before the pictures are ready', async () => {
    const { mask, maskView, show, take, look, shots, ticker } = setup()
    show(FULL, 'full')
    // Ползунок уже в другом месте, а на сайте — сохранённая посадка
    const moved = { ...fit, offset: [80, 0, 0] as [number, number, number] }
    mask.setFit(moved)
    maskView.setFit(moved)
    const before = look()

    void take()
    await settle()

    expect(shots).toHaveLength(2)
    expect(shots[0].turn).not.toBe(before.turn)
    expect(look()).toEqual(before)
    expect(ticker.invalidate).toHaveBeenCalled()
  })

  it('takes the saved fit and not the one on the stage', async () => {
    const plain = setup()
    plain.show(FULL, 'full')
    void plain.take()
    await settle()
    const moving = setup()
    moving.show(FULL, 'full')
    const moved = { ...fit, scale: 2 }
    moving.mask.setFit(moved)
    moving.maskView.setFit(moved)
    void moving.take()
    await settle()

    expect(moving.shots[0].box.getSize(new Vector3()).toArray()).toEqual(
      plain.shots[0].box.getSize(new Vector3()).toArray()
    )
  })

  it('loads the full mask when the copy for phones is on the stage, and frees it afterwards', async () => {
    const { maskView, show, take, look, loads, shots, files, reflections } = setup()
    show(LIGHT, 'light')
    const before = look()
    const taking = take()
    await settle()
    expect(loads.map(({ url }) => url)).toEqual([model.url])
    expect(shots).toHaveLength(0)

    const full = createModel('full')
    const freed = vi.spyOn(full.geometry, 'dispose')
    const envMaps: unknown[] = []
    reflections.bake.mockImplementation(() => {
      const map = new Texture()
      envMaps.push(map)
      return map
    })
    loads[0].resolve(full)
    await settle()

    expect(shots.map(({ meshes }) => meshes.filter((name) => name === 'light' || name === 'full'))).toEqual([
      ['full'],
      ['full'],
    ])
    expect(look()).toEqual(before)
    // Прежняя карта отражений освобождена: маска на экране получила новую
    const light = maskView.root.getObjectByName('light') as Mesh
    expect(envMaps).toEqual([(light.material as MeshStandardMaterial).envMap])
    for (const finish of files) finish(new Blob())
    await taking
    expect(freed).toHaveBeenCalled()
  })

  it('does not take a mask in a room of another one', async () => {
    const { show, take, shots, loads } = setup()
    show({ ...LIGHT, roomColor: '#123456' }, 'light')
    const taking = take()
    await settle()
    loads[0].resolve(createModel('full'))

    expect(await taking).toEqual({ problem: 'preview' })
    expect(shots).toHaveLength(0)
  })

  it('does not take a mask without the figure', async () => {
    const { show, take, shots } = setup({ hasFigure: false })
    show(FULL, 'full')

    expect(await take()).toEqual({ problem: 'preview' })
    expect(shots).toHaveLength(0)
  })

  it('reports a preview that failed and a full mask that did not load', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { mask, show, take, loads } = setup()
    mask.preview(FULL)
    const waiting = take()
    mask.reportError(mask.showroom!)
    expect(await waiting).toEqual({ problem: 'preview' })

    show(LIGHT, 'light')
    const loading = take()
    await settle()
    loads[0].reject(new ModelLoadError('HTTP 403', { status: 403 }))
    expect(await loading).toEqual({ problem: 'preview' })
    expect(reportError).not.toHaveBeenCalled()
  })

  it('reports a shot that failed and leaves the stage as it was', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { show, take, look, shoot } = setup()
    show(FULL, 'full')
    const before = look()
    const error = new Error('lost')
    shoot.mockImplementation(() => {
      throw error
    })

    expect(await take()).toEqual({ problem: 'preview' })
    expect(reportError).toHaveBeenCalledWith(error)
    expect(look()).toEqual(before)
  })

  it('stops loading when the request is cancelled', async () => {
    const { show, take, abort, loads, shots } = setup()
    show(LIGHT, 'light')
    const taking = take()
    await settle()
    abort.abort()
    await expect(taking).rejects.toBe(abort.signal.reason)
    expect(loads[0].signal.aborted).toBe(true)

    const full = createModel('full')
    const freed = vi.spyOn(full.geometry, 'dispose')
    loads[0].resolve(full)
    await settle()
    expect(shots).toHaveLength(0)
    expect(freed).toHaveBeenCalled()
  })
})
