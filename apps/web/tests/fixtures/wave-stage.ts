import { BoxGeometry, Mesh, MeshStandardMaterial, Texture } from 'three'
import type {
  HemisphereLight,
  MeshLambertMaterial,
  Object3D,
  WebGLProgramParametersWithUniforms,
  WebGLRenderer,
} from 'three'
import { vi } from 'vitest'

import { FIGURE_RIG } from '#src/assets/figure/rig'
import { MaskController } from '#src/controllers/mask'
import { RoomController } from '#src/controllers/room'
import { WaveController } from '#src/controllers/wave'
import { WordController } from '#src/controllers/word'
import { Ticker } from '#src/engine/ticker'
import type { FrameInfo } from '#src/engine/types'
import { MaskStore } from '#src/stores/mask'
import { TourStore } from '#src/stores/tour'
import { ViewStore } from '#src/stores/view'
import { FigureView } from '#src/views/figure'
import { LightView } from '#src/views/light'
import { MaskView } from '#src/views/mask'
import { RoomView } from '#src/views/room'
import type { Rect } from '#src/views/types'
import { WaveView } from '#src/views/wave'
import { WordView } from '#src/views/word'
import { SHOWROOM_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'

import { createFigure } from './figure'

export const STAGE = { width: 1440, height: 900 }
export const FACE = { x: 800, y: 300 }

/** Комнаты масок по их `id`. */
export const ROOM_COLORS: Record<string, string> = { warm: '#c08a70', cold: '#7090c0', green: '#80b080' }
export const TITLES: Record<string, string> = { warm: 'Warm One', cold: 'Cold One', green: 'Green One' }

/** Даёт отработать цепочкам промисов. */
export const settle = () => new Promise((resolve) => setImmediate(resolve))

const createModel = (name: string) => {
  const model = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  model.name = name
  const freed = vi.fn()
  model.geometry.addEventListener('dispose', freed)
  return { model, freed }
}

/**
 * Волна на настоящих сторах, видах и контроллерах. Кадры выдаёт тест, камера стоит на месте, загрузка отвечает по его
 * команде, а вместо шрифта — запись о том, что набирали.
 */
export const createWaveStage = async ({ isReduced = false } = {}) => {
  const motion = { matches: isReduced }
  const clock = { time: 1000 }
  let next: ((time: number) => void) | null = null
  const page = {
    document: Object.assign(new EventTarget(), { hidden: false }),
    requestAnimationFrame: (callback: (time: number) => void) => {
      next = callback
      return 1
    },
    cancelAnimationFrame: () => {
      next = null
    },
  }
  const window = { matchMedia: () => motion as unknown as MediaQueryList }
  const ticker = new Ticker(page)

  const store = new MaskStore({
    get: async (id) => ({
      ...SHOWROOM_FIXTURE,
      id,
      title: TITLES[id],
      roomColor: ROOM_COLORS[id],
      model: { ...SHOWROOM_FIXTURE.model, url: id },
    }),
  })
  const target = new ViewStore()
  const storage = { getItem: () => null, setItem: () => {} }
  const tour = new TourStore(target, store, { localStorage: storage as unknown as Storage })

  const loads: { name: string; resolve: () => void; freed: () => number }[] = []
  const loader = {
    load: ({ url }: { url: string }) =>
      new Promise<Object3D>((resolve) => {
        const { model, freed } = createModel(url)
        loads.push({ name: url, resolve: () => resolve(model), freed: () => freed.mock.calls.length })
      }),
  }

  const [waveView, wordView, light] = [new WaveView(), new WordView(), new LightView(false)]
  const [mask, room, figure] = [new MaskView(waveView), new RoomView(waveView, wordView), new FigureView(waveView)]
  figure.setModel(createFigure(), FIGURE_RIG)
  const camera = { view: { turn: 0, zoom: 0, face: FACE, height: STAGE.height } }
  const typeset = vi.fn((title: string, zone: Rect) => ({
    image: { title } as unknown as HTMLCanvasElement,
    place: zone,
  }))
  const word = new WordController(store, target, wordView, { load: async () => {}, typeset }, camera, ticker)
  const reflections = { bake: vi.fn(() => new Texture()) }
  const roomController = new RoomController(store, room, light, mask, ticker, figure, wordView, waveView)
  const wave = new WaveController(store, tour, target, camera, roomController, word, mask, waveView, ticker, window)
  const maskController = new MaskController(
    store,
    loader,
    mask,
    { prepare: () => {}, wait: async () => {} },
    wave,
    ticker
  )

  maskController.mount()
  roomController.mount(reflections)
  word.mount()
  wave.mount()
  word.resize(STAGE.width, STAGE.height)
  wave.resize(STAGE.width, STAGE.height)
  let last: FrameInfo | null = null
  ticker.start((info) => {
    word.place()
    last = info
  })
  await settle()

  /** Выдаёт кадр через `ms`; `false` — его никто не ждёт. */
  const frame = (ms = 10): boolean => {
    clock.time += ms
    const callback = next
    next = null
    callback?.(clock.time)
    return callback !== null
  }
  const frames = (count: number, ms?: number) => {
    for (let i = 0; i < count; i++) frame(ms)
  }
  /** Выбирает маску и отдаёт её модель. */
  const show = async (id: string) => {
    await store.select(id)
    loads.at(-1)?.resolve()
    await settle()
  }
  /** Маски на лице и что каждая из них делает. */
  const worn = () => {
    const masks: { name: string; side: number; hasShadow: boolean }[] = []
    mask.root.traverse((node) => {
      if (!(node instanceof Mesh)) return
      const shader = { uniforms: {}, vertexShader: PLACES, fragmentShader: PLACES }
      const { material } = node as Mesh<BoxGeometry, MeshStandardMaterial>
      material.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, {} as WebGLRenderer)
      const { waveSide } = shader.uniforms as { waveSide: { value: number } }
      masks.push({ name: node.name, side: waveSide.value, hasShadow: node.castShadow })
    })
    return masks
  }
  const titleOf = (side: 'inside' | 'outside') =>
    (wordView.uniforms[side].letters.value?.image as { title: string } | undefined)?.title ?? null
  const ambient = light.root.children.find((node) => 'groundColor' in node) as HemisphereLight

  return {
    store,
    target,
    tour,
    wave,
    waveView,
    wordView,
    word,
    mask,
    maskController,
    roomController,
    light,
    reflections,
    loads,
    typeset,
    motion,
    camera,
    frame,
    frames,
    show,
    worn,
    titleOf,
    /** Прошлый кадр дороже обычного: по нему о скорости не судят. */
    isCostly: () => last?.isRenewed ?? false,
    radius: () => waveView.uniforms.waveRadius.value,
    wallColor: () => `#${(room.root.material as MeshLambertMaterial).color.getHexString()}`,
    ambientColor: () => `#${ambient.color.getHexString()}`,
  }
}

/** Все места шейдера, которые ищут добавки: сам он в этих тестах не нужен. */
const PLACES = [
  'void main() {',
  '#include <project_vertex>',
  'vec4 diffuseColor = vec4( diffuse, opacity );',
  '#include <lights_fragment_begin>',
  '#include <opaque_fragment>',
].join('\n')
