import { MathUtils, Raycaster, Vector2, Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { CameraController } from '#src/controllers/camera'
import { FACE_HEIGHT, HEAD_TOP } from '#src/controllers/constants'
import { frameAt, zoomAt } from '#src/controllers/utils'
import { ShowroomScene } from '#src/scenes/showroom'
import { ViewStore } from '#src/stores/view'
import { NO_INSETS, PLAN_ZOOM, TILT_MAX, TILT_MIN, ZOOM_MAX, ZOOM_MIN } from '#src/stores/view-constants'
import type { Insets } from '#src/stores/view-constants'
import { MASK_CENTER_Y, MASK_HEIGHT, MASK_WIDTH } from '#src/views/constants'
import { FigureView } from '#src/views/figure'
import { LightView } from '#src/views/light'
import { MaskView } from '#src/views/mask'
import { RoomView } from '#src/views/room'
import { WordView } from '#src/views/word'

/** Глубина маски с запасом на нос и рога, метры. */
const MASK_DEPTH = 0.2

type View = { turn?: number; tilt?: number; zoom?: number; insets?: Insets }

/** Сцена с камерой, которая уже дошла до вида. */
const createStage = (width: number, height: number, { turn, tilt = 0, zoom = 0, insets = NO_INSETS }: View = {}) => {
  const controller = { mount: vi.fn(), restore: vi.fn(), resize: vi.fn(), destroy: vi.fn() }
  const [mask, figure, room, store] = [new MaskView(), new FigureView(), new RoomView(), new ViewStore()]
  // Без движения вид встаёт на место сразу
  const window = { matchMedia: (query: string) => ({ matches: query.includes('reduced') }) as MediaQueryList }
  const light = new LightView(false)
  const ticker = { add: vi.fn(), invalidate: vi.fn() }
  const gestures = { start: vi.fn(), stop: vi.fn() }
  type Controllers = ConstructorParameters<typeof ShowroomScene>
  const view = new CameraController(store, { shown: null }, gestures, light, ticker, window)
  const stage = new ShowroomScene(
    view,
    controller as unknown as Controllers[1],
    controller as unknown as Controllers[2],
    controller as unknown as Controllers[3],
    controller as unknown as Controllers[4],
    controller as unknown as Controllers[5],
    controller as unknown as Controllers[6],
    mask,
    figure,
    room,
    light,
    new WordView()
  )
  view.mount()
  stage.resize(width, height)
  store.setInsets(insets)
  store.zoomTo(zoom)
  store.tiltBy(tilt)
  if (turn !== undefined) store.turnTo(turn)
  stage.scene.updateMatrixWorld()
  stage.camera.updateMatrixWorld()
  return { stage, mask, room, light, camera: stage.camera as PerspectiveCamera }
}

const SCREENS = [
  { name: 'phone, portrait', width: 390, height: 844 },
  { name: 'phone, landscape', width: 844, height: 390 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'square', width: 900, height: 900 },
  { name: 'desktop', width: 1920, height: 1080 },
]

/** Верх кадра над верхом головы, метры. */
const airOf = (zoom: number, aspect: number) => {
  const { height, centerY } = frameAt(zoom, aspect)
  return centerY + height / 2 - HEAD_TOP
}

describe('frameAt', () => {
  it.each([
    { name: 'a wide screen', aspect: 16 / 9, full: 1.92, close: 0.76, detail: 0.34, air: 0.13 },
    { name: 'the last wide screen', aspect: 0.95, full: 1.92, close: 0.76, detail: 0.34, air: 0.13 },
    { name: 'a tablet', aspect: 0.75, full: 2.05, close: 0.86, detail: 0.5, air: 0.24 },
    { name: 'a short phone', aspect: 0.6, full: 2.05, close: 1, detail: 0.5, air: 0.24 },
    { name: 'a tall phone', aspect: 0.46, full: 2.05, close: 1.12, detail: 0.3 / 0.46, air: 0.24 },
    { name: 'a very tall phone', aspect: 0.32, full: 2.5, close: 1.12, detail: 0.84, air: 0.24 },
  ])('follows the design on $name', ({ aspect, full, close, detail, air }) => {
    const heightAt = (zoom: number) => frameAt(zoom, aspect).height

    expect(heightAt(PLAN_ZOOM.full)).toBeCloseTo(full, 6)
    expect(heightAt(PLAN_ZOOM.close)).toBeCloseTo(close, 6)
    expect(heightAt(PLAN_ZOOM.detail)).toBeCloseTo(detail, 6)
    expect(heightAt(ZOOM_MAX)).toBeCloseTo(0.12, 6)
    // Приближение ровное: на полпути — среднее геометрическое
    expect(heightAt(0.5)).toBeCloseTo(Math.sqrt(close * detail), 6)

    expect(airOf(PLAN_ZOOM.close, aspect)).toBeCloseTo(air, 6)
    expect(airOf(PLAN_ZOOM.full, aspect)).toBeCloseTo(0.6 * (full - FACE_HEIGHT - HEAD_TOP), 6)
    expect(frameAt(PLAN_ZOOM.detail, aspect).centerY).toBeCloseTo(MASK_CENTER_Y, 6)
  })

  it('shifts the face to the right on a wide screen only and centers it on the detail plan', () => {
    expect(frameAt(-1, 1.6).shift).toBeCloseTo(0.075, 9)
    expect(frameAt(0, 1.6).shift).toBeCloseTo(0.075, 9)
    expect(frameAt(0.5, 1.6).shift).toBeLessThan(0.075)
    expect(frameAt(1, 1.6).shift).toBeCloseTo(0, 9)
    expect(frameAt(0, 0.95).shift).toBe(0)
    expect(frameAt(0, 0.5).shift).toBe(0)
  })

  it('moves smoothly and finds the zoom back by the height', () => {
    for (const aspect of [0.3, 0.46, 0.75, 1.6, 3]) {
      let previous = frameAt(ZOOM_MIN, aspect)
      for (let zoom = ZOOM_MIN; zoom <= ZOOM_MAX; zoom += 0.01) {
        const frame = frameAt(zoom, aspect)
        expect(zoomAt(frame.height, aspect)).toBeCloseTo(zoom, 6)
        expect(frame.height).toBeLessThanOrEqual(previous.height)
        expect(Math.abs(frame.centerY - previous.centerY)).toBeLessThan(0.02)
        expect(Math.abs(frame.shift - previous.shift)).toBeLessThan(0.002)
        previous = frame
      }
      expect(zoomAt(100, aspect)).toBe(ZOOM_MIN)
      expect(zoomAt(0.01, aspect)).toBe(ZOOM_MAX)
    }
  })
})

describe('ShowroomScene', () => {
  it.each(SCREENS)('keeps the whole mask in the frame at any turn: $name', ({ width, height }) => {
    for (let turn = 0; turn < 2 * Math.PI; turn += Math.PI / 12) {
      const { mask, camera } = createStage(width, height, { turn })
      const corners = [-1, 1].flatMap((x) =>
        [-1, 1].flatMap((y) =>
          [0, MASK_DEPTH].map((z) =>
            mask.root
              .localToWorld(new Vector3((x * MASK_WIDTH) / 2, MASK_CENTER_Y + (y * MASK_HEIGHT) / 2, z))
              .project(camera)
          )
        )
      )

      for (const { x, y } of corners) {
        expect(Math.abs(x)).toBeLessThan(0.95)
        expect(Math.abs(y)).toBeLessThan(0.85)
      }
    }
  })

  it('shows the frame height at the face and builds the frame in the free zone', () => {
    const edges = (insets?: Insets) => {
      const { camera } = createStage(1440, 900, { insets })
      const { centerY, height } = frameAt(0, insets ? 1000 / 800 : 1.6)
      const top = new Vector3(0, FACE_HEIGHT + centerY + height / 2, 0).project(camera)
      const bottom = new Vector3(0, FACE_HEIGHT + centerY - height / 2, 0).project(camera)
      return [top.x, top.y, bottom.y].map((value) => Number(value.toFixed(6)))
    }

    expect(edges()).toEqual([0.15, 1, -1])
    // Слева 400 px, справа 40, сверху 20, снизу 80
    const { shift } = frameAt(0, 1.25)
    const x = ((400 + 1000 * (0.5 + shift)) / 1440) * 2 - 1
    expect(edges({ top: 20, right: 40, bottom: 80, left: 400 })).toEqual([
      Number(x.toFixed(6)),
      Number((1 - 40 / 900).toFixed(6)),
      Number((-1 + 160 / 900).toFixed(6)),
    ])
  })

  it('does not run into the mask at the closest zoom', () => {
    const { camera } = createStage(1440, 900, { zoom: ZOOM_MAX })

    expect(camera.position.z - MASK_DEPTH).toBeGreaterThan(camera.near)
    expect(new Vector3(0, FACE_HEIGHT + MASK_CENTER_Y + 0.06, 0).project(camera).y).toBeCloseTo(1, 6)
  })

  it.each([...SCREENS, { name: 'ultrawide', width: 3840, height: 1080 }, { name: 'strip', width: 320, height: 1200 }])(
    'never shows the edge of the room: $name',
    ({ width, height }) => {
      for (const zoom of [-1, -0.5, 0, 1, 2]) {
        for (const tilt of [TILT_MIN, 0, TILT_MAX]) {
          const { room, camera } = createStage(width, height, { zoom, tilt })
          for (const [x, y] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ]) {
            const ray = new Raycaster()
            ray.setFromCamera(new Vector2(x, y), camera)
            const [hit] = ray.intersectObject(room.root)
            expect(hit, `zoom ${zoom}, tilt ${MathUtils.radToDeg(tilt)}, corner ${x} ${y}`).toBeDefined()
            expect(hit.distance).toBeLessThan(camera.far)
          }
        }
      }
    }
  )
})
