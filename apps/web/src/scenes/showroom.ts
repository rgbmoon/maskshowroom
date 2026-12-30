import { inject, injectable } from 'inversify'
import { Scene } from 'three'
import type { Camera } from 'three'

import type { CameraController } from '#src/controllers/camera'
import { FACE_HEIGHT } from '#src/controllers/constants'
import type { FigureController } from '#src/controllers/figure'
import type { MaskController } from '#src/controllers/mask'
import type { RoomController } from '#src/controllers/room'
import type { SnapshotController } from '#src/controllers/snapshot'
import type { WaveController } from '#src/controllers/wave'
import type { WordController } from '#src/controllers/word'
import type { ReflectionSource, SnapshotSource, StageScene } from '#src/engine/types'
import { TOKENS } from '#src/tokens'
import type { FigureView } from '#src/views/figure'
import type { LightView } from '#src/views/light'
import type { MaskView } from '#src/views/mask'
import type { RoomView } from '#src/views/room'
import type { WordView } from '#src/views/word'

/** Сцена шоурума: фигура в маске на поворотном узле, комната цвета маски с её названием на стене, свет и камера. */
@injectable()
export class ShowroomScene implements StageScene {
  readonly scene = new Scene()
  readonly camera: Camera

  private readonly view: CameraController
  private readonly mask: MaskController
  private readonly figure: FigureController
  private readonly room: RoomController
  private readonly snapshot: SnapshotController
  private readonly wave: WaveController
  private readonly word: WordController
  private readonly wordView: WordView

  constructor(
    @inject(TOKENS.cameraController) view: CameraController,
    @inject(TOKENS.maskController) mask: MaskController,
    @inject(TOKENS.figureController) figure: FigureController,
    @inject(TOKENS.roomController) room: RoomController,
    @inject(TOKENS.snapshotController) snapshot: SnapshotController,
    @inject(TOKENS.waveController) wave: WaveController,
    @inject(TOKENS.wordController) word: WordController,
    @inject(TOKENS.maskView) maskView: MaskView,
    @inject(TOKENS.figureView) figureView: FigureView,
    @inject(TOKENS.roomView) roomView: RoomView,
    @inject(TOKENS.lightView) light: LightView,
    @inject(TOKENS.wordView) wordView: WordView
  ) {
    this.view = view
    this.mask = mask
    this.figure = figure
    this.room = room
    this.snapshot = snapshot
    this.wave = wave
    this.word = word
    this.wordView = wordView
    this.camera = view.camera

    figureView.face.position.y = FACE_HEIGHT
    light.root.position.y = FACE_HEIGHT
    figureView.face.add(maskView.root)
    view.turntable.add(figureView.root)
    this.scene.add(view.turntable, roomView.root, light.root)
    // Надпись держится кадра, какой бы контроллер его ни попросил
    this.scene.onBeforeRender = () => this.word.place()
  }

  mount(reflections: ReflectionSource, snapshots: SnapshotSource): void {
    this.view.mount()
    this.figure.mount()
    this.mask.mount()
    this.room.mount(reflections)
    this.word.mount()
    this.wave.mount()
    this.snapshot.mount(this.scene, reflections, this.withoutWord(snapshots))
  }

  restore(): void {
    this.room.restore()
  }

  resize(width: number, height: number): void {
    this.view.resize(width, height)
    this.word.resize(width, height)
    this.wave.resize(width, height)
  }

  destroy(): void {
    this.snapshot.destroy()
    this.wave.destroy()
    this.word.destroy()
    this.view.destroy()
    this.mask.destroy()
    this.figure.destroy()
    this.room.destroy()
  }

  /** На снимке маска одна и стена пустая: волну он не застаёт, а название прячет. */
  private withoutWord(snapshots: SnapshotSource): SnapshotSource {
    return {
      shoot: (...shot) => {
        this.wave.finish()
        return this.wordView.whileHidden(() => snapshots.shoot(...shot))
      },
    }
  }
}
