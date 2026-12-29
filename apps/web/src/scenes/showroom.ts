import { inject, injectable } from 'inversify'
import { PerspectiveCamera, Scene } from 'three'

import type { MaskController } from '#src/controllers/mask'
import type { RoomController } from '#src/controllers/room'
import type { ReflectionSource, StageScene } from '#src/engine/types'
import { TOKENS } from '#src/tokens'
import type { LightView } from '#src/views/light'
import type { MaskView } from '#src/views/mask'
import type { RoomView } from '#src/views/room'

import { CAMERA_FAR, CAMERA_FOV, CAMERA_NEAR, FACE_HEIGHT, MASK_TURN } from './constants'
import { closeFrame } from './utils'

/** Сцена шоурума: маска в комнате своего цвета, свет и камера. */
@injectable()
export class ShowroomScene implements StageScene {
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR)

  private readonly mask: MaskController
  private readonly room: RoomController
  private readonly light: LightView

  constructor(
    @inject(TOKENS.maskController) mask: MaskController,
    @inject(TOKENS.roomController) room: RoomController,
    @inject(TOKENS.maskView) maskView: MaskView,
    @inject(TOKENS.roomView) roomView: RoomView,
    @inject(TOKENS.lightView) light: LightView
  ) {
    this.mask = mask
    this.room = room
    this.light = light

    maskView.root.position.y = FACE_HEIGHT
    maskView.root.rotation.y = MASK_TURN
    light.root.position.y = FACE_HEIGHT
    this.scene.add(maskView.root, roomView.root, light.root)
  }

  mount(reflections: ReflectionSource): void {
    this.mask.mount()
    this.room.mount(reflections)
  }

  restore(): void {
    this.room.restore()
  }

  resize(width: number, height: number): void {
    const frame = closeFrame(width / height)
    this.light.setFrame(frame)
    this.camera.aspect = width / height
    this.camera.position.set(0, FACE_HEIGHT + frame.centerY, frame.distance)
    this.camera.updateProjectionMatrix()
  }

  destroy(): void {
    this.mask.destroy()
    this.room.destroy()
  }
}
