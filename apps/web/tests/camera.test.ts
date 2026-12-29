import { Raycaster, Vector2, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { FACE_HEIGHT, HEAD_TOP } from '#src/scenes/constants'
import { ShowroomScene } from '#src/scenes/showroom'
import { closeFrame } from '#src/scenes/utils'
import { MASK_CENTER_Y, MASK_HEIGHT, MASK_WIDTH } from '#src/views/constants'
import { LightView } from '#src/views/light'
import { MaskView } from '#src/views/mask'
import { RoomView } from '#src/views/room'

/** Глубина маски с запасом на нос и рога, метры. */
const MASK_DEPTH = 0.2

const createStage = (width: number, height: number) => {
  const controller = { mount: vi.fn(), restore: vi.fn(), destroy: vi.fn() }
  const [mask, room] = [new MaskView(), new RoomView()]
  const light = new LightView({ matchMedia: () => ({ matches: false }) as MediaQueryList })
  type Controllers = ConstructorParameters<typeof ShowroomScene>
  const stage = new ShowroomScene(
    controller as unknown as Controllers[0],
    controller as unknown as Controllers[1],
    mask,
    room,
    light
  )
  stage.resize(width, height)
  stage.scene.updateMatrixWorld()
  stage.camera.updateMatrixWorld()
  return { stage, mask, room }
}

const SCREENS = [
  { name: 'phone, portrait', width: 390, height: 844 },
  { name: 'phone, landscape', width: 844, height: 390 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'desktop', width: 1920, height: 1080 },
]

describe('closeFrame', () => {
  it.each([
    { name: 'a wide screen', aspect: 16 / 9, isPortrait: false, height: 0.76, air: 0.13 },
    { name: 'the last wide screen', aspect: 0.95, isPortrait: false, height: 0.76, air: 0.13 },
    { name: 'a tablet', aspect: 0.75, isPortrait: true, height: 0.86, air: 0.24 },
    { name: 'a short phone', aspect: 0.6, isPortrait: true, height: 1, air: 0.24 },
    { name: 'a tall phone', aspect: 0.46, isPortrait: true, height: 1.12, air: 0.24 },
  ])('follows the design on $name', ({ aspect, isPortrait, height, air }) => {
    const frame = closeFrame(aspect)

    expect(frame.isPortrait).toBe(isPortrait)
    expect(frame.height).toBeCloseTo(height, 6)
    expect(frame.centerY + frame.height / 2).toBeCloseTo(HEAD_TOP + air, 6)
  })
})

describe('ShowroomScene', () => {
  it.each(SCREENS)('keeps the whole mask in the frame with a margin: $name', ({ width, height }) => {
    const { stage, mask } = createStage(width, height)

    const corners = [-1, 1].flatMap((x) =>
      [-1, 1].flatMap((y) =>
        [0, MASK_DEPTH].map((z) =>
          mask.root
            .localToWorld(new Vector3((x * MASK_WIDTH) / 2, MASK_CENTER_Y + (y * MASK_HEIGHT) / 2, z))
            .project(stage.camera)
        )
      )
    )

    for (const { x, y } of corners) {
      expect(Math.abs(x)).toBeLessThan(0.85)
      expect(Math.abs(y)).toBeLessThan(0.85)
    }
  })

  it('shows the frame height at the mask', () => {
    const { stage } = createStage(1440, 900)
    const { centerY, height } = closeFrame(1.6)

    const top = new Vector3(0, FACE_HEIGHT + centerY + height / 2, 0).project(stage.camera)

    expect(top.y).toBeCloseTo(1, 6)
  })

  it.each([...SCREENS, { name: 'ultrawide', width: 3840, height: 1080 }, { name: 'strip', width: 320, height: 1200 }])(
    'never shows the edge of the room: $name',
    ({ width, height }) => {
      const { stage, room } = createStage(width, height)

      for (const [x, y] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        const ray = new Raycaster()
        ray.setFromCamera(new Vector2(x, y), stage.camera)
        const [hit] = ray.intersectObject(room.root)
        expect(hit).toBeDefined()
        expect(hit.distance).toBeLessThan(stage.camera.far)
      }
    }
  )
})
