import { inject, injectable } from 'inversify'
import { Scene } from 'three'
import type { Camera } from 'three'

import type { CameraController } from '#src/controllers/camera'
import { FACE_HEIGHT } from '#src/controllers/constants'
import type { FigureController } from '#src/controllers/figure'
import type { MaskController } from '#src/controllers/mask'
import type { RoomController } from '#src/controllers/room'
import type { SnapshotController } from '#src/controllers/snapshot'
import type { ReflectionSource, SnapshotSource, StageScene } from '#src/engine/types'
import { TOKENS } from '#src/tokens'
import type { FigureView } from '#src/views/figure'
import type { LightView } from '#src/views/light'
import type { MaskView } from '#src/views/mask'
import type { RoomView } from '#src/views/room'

/** Сцена шоурума: фигура в маске на поворотном узле, комната цвета маски, свет и камера. */
@injectable()
export class ShowroomScene implements StageScene {
  readonly scene = new Scene()
  readonly camera: Camera

  private readonly view: CameraController
  private readonly mask: MaskController
  private readonly figure: FigureController
  private readonly room: RoomController
  private readonly snapshot: SnapshotController

  constructor(
    @inject(TOKENS.cameraController) view: CameraController,
    @inject(TOKENS.maskController) mask: MaskController,
    @inject(TOKENS.figureController) figure: FigureController,
    @inject(TOKENS.roomController) room: RoomController,
    @inject(TOKENS.snapshotController) snapshot: SnapshotController,
    @inject(TOKENS.maskView) maskView: MaskView,
    @inject(TOKENS.figureView) figureView: FigureView,
    @inject(TOKENS.roomView) roomView: RoomView,
    @inject(TOKENS.lightView) light: LightView
  ) {
    this.view = view
    this.mask = mask
    this.figure = figure
    this.room = room
    this.snapshot = snapshot
    this.camera = view.camera

    figureView.face.position.y = FACE_HEIGHT
    light.root.position.y = FACE_HEIGHT
    figureView.face.add(maskView.root)
    view.turntable.add(figureView.root)
    this.scene.add(view.turntable, roomView.root, light.root)
  }

  mount(reflections: ReflectionSource, snapshots: SnapshotSource): void {
    this.view.mount()
    this.figure.mount()
    this.mask.mount()
    this.room.mount(reflections)
    this.snapshot.mount(this.scene, reflections, snapshots)
  }

  restore(): void {
    this.room.restore()
  }

  resize(width: number, height: number): void {
    this.view.resize(width, height)
  }

  destroy(): void {
    this.snapshot.destroy()
    this.view.destroy()
    this.mask.destroy()
    this.figure.destroy()
    this.room.destroy()
  }
}
