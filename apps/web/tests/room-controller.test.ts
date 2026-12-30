import { configure } from 'mobx'
import { Mesh, MeshStandardMaterial, SphereGeometry, Texture } from 'three'
import type { Object3D, Scene, MeshLambertMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { MaskController } from '#src/controllers/mask'
import { RoomController } from '#src/controllers/room'
import { MASK_STATUS } from '#src/stores/constants'
import { MaskStore } from '#src/stores/mask'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import { FigureView } from '#src/views/figure'
import { LightView } from '#src/views/light'
import { MaskView } from '#src/views/mask'
import { RoomView } from '#src/views/room'
import { WaveView } from '#src/views/wave'
import { WordView } from '#src/views/word'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

configure({ enforceActions: 'always' })

const COLORS: Record<string, string> = { warm: '#c08a70', cold: '#7090c0' }

const settle = () => new Promise((resolve) => setImmediate(resolve))

const setup = () => {
  const store = new MaskStore({ get: async (id) => ({ ...SHOWROOM_FIXTURE, id, roomColor: COLORS[id] }) })
  const loads: { resolve: (model: Object3D) => void; reject: (error: Error) => void }[] = []
  const loader = { load: () => new Promise<Object3D>((resolve, reject) => loads.push({ resolve, reject })) }
  const [room, mask] = [new RoomView(), new MaskView()]
  const light = new LightView(false)
  const colorOf = () => `#${(room.root.material as MeshLambertMaterial).color.getHexString()}`

  const baked: Texture[] = []
  const bake = vi.fn((_surroundings: Scene) => {
    const texture = new Texture()
    baked.push(texture)
    return texture
  })

  const ticker = { invalidate: vi.fn() }
  const wave = { settle: async () => {}, wear: (model: Object3D) => mask.setModel(model) }
  const maskController = new MaskController(
    store,
    loader,
    mask,
    { prepare: () => {}, wait: async () => {} },
    wave,
    ticker
  )
  const [figure, word] = [new FigureView(), new WordView()]
  const controller = new RoomController(store, room, light, mask, ticker, figure, word, new WaveView())
  maskController.mount()
  controller.mount({ bake })
  return { store, loads, light, mask, colorOf, baked, bake, ticker, controller }
}

const createModel = () => new Mesh(new SphereGeometry(), new MeshStandardMaterial())

describe('RoomController', () => {
  it('starts with the neutral room', () => {
    const { colorOf, bake, light, ticker } = setup()

    expect(colorOf()).toBe(NEUTRAL_ROOM_COLOR)
    expect(bake).toHaveBeenCalledExactlyOnceWith(light.surroundings)
    expect(ticker.invalidate).toHaveBeenCalled()
  })

  it('repaints with the mask on the screen, not with the chosen one', async () => {
    const { store, loads, colorOf, bake, mask, baked } = setup()
    const model = createModel()

    await store.select('warm')
    expect(colorOf()).toBe(NEUTRAL_ROOM_COLOR)

    // Кадр рисуется не раньше следующей задачи: к нему готовы и маска, и цвет
    const painted = vi.spyOn(mask, 'setModel').mockImplementation(function (this: MaskView, ...args) {
      MaskView.prototype.setModel.apply(this, args)
      queueMicrotask(() => expect(colorOf()).toBe(COLORS.warm))
    })
    loads[0].resolve(model)
    await settle()

    expect(painted).toHaveBeenCalledOnce()
    expect(colorOf()).toBe(COLORS.warm)
    expect(bake).toHaveBeenCalledTimes(2)
    expect(model.material.envMap).toBe(baked[1])
  })

  it('keeps the color when the next mask does not load', async () => {
    const { store, loads, colorOf } = setup()
    await store.select('warm')
    loads[0].resolve(createModel())
    await settle()
    vi.stubGlobal('window', { reportError: vi.fn() })

    await store.select('cold')
    loads[1].reject(new Error('broken'))
    await settle()
    vi.unstubAllGlobals()

    expect(store.status).toBe(MASK_STATUS.error)
    expect(colorOf()).toBe(COLORS.warm)
  })

  it('bakes the reflections again after a lost context', async () => {
    const { store, loads, bake, baked, controller } = setup()
    const model = createModel()
    await store.select('warm')
    loads[0].resolve(model)
    await settle()

    controller.restore()

    expect(bake).toHaveBeenCalledTimes(3)
    expect(model.material.envMap).toBe(baked[2])
  })
})
