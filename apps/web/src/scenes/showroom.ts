import { inject, injectable } from 'inversify'
import { Scene } from 'three'
import type { Camera } from 'three'

import type { CameraController } from '#src/controllers/camera'
import { FACE_HEIGHT } from '#src/controllers/constants'
import type { MaskController } from '#src/controllers/mask'
import type { RoomController } from '#src/controllers/room'
import type { ReflectionSource, StageScene } from '#src/engine/types'
import { TOKENS } from '#src/tokens'
import type { LightView } from '#src/views/light'
import type { MaskView } from '#src/views/mask'
import type { RoomView } from '#src/views/room'

/** Сцена шоурума: маска на поворотном узле в комнате своего цвета, свет и камера. */
@injectable()
export class ShowroomScene implements StageScene {
  readonly scene = new Scene()
  readonly camera: Camera

  private readonly view: CameraController
  private readonly mask: MaskController
  private readonly room: RoomController

  constructor(
    @inject(TOKENS.cameraController) view: CameraController,
    @inject(TOKENS.maskController) mask: MaskController,
    @inject(TOKENS.roomController) room: RoomController,
    @inject(TOKENS.maskView) maskView: MaskView,
    @inject(TOKENS.roomView) roomView: RoomView,
    @inject(TOKENS.lightView) light: LightView
  ) {
    this.view = view
    this.mask = mask
    this.room = room
    this.camera = view.camera

    maskView.root.position.y = FACE_HEIGHT
    light.root.position.y = FACE_HEIGHT
    view.turntable.add(maskView.root)
    this.scene.add(view.turntable, roomView.root, light.root)
  }

  mount(reflections: ReflectionSource): void {
    this.view.mount()
    this.mask.mount()
    this.room.mount(reflections)
  }

  restore(): void {
    this.room.restore()
  }

  resize(width: number, height: number): void {
    this.view.resize(width, height)
  }

  destroy(): void {
    this.view.destroy()
    this.mask.destroy()
    this.room.destroy()
  }
}
