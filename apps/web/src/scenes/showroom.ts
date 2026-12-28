import { inject, injectable } from 'inversify'
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene } from 'three'

import type { MaskController } from '#src/controllers/mask'
import type { StageScene } from '#src/engine/types'
import { TOKENS } from '#src/tokens'
import type { MaskView } from '#src/views/mask'

import { BACKGROUND_COLOR, CAMERA_FAR, CAMERA_FOV, CAMERA_NEAR, FRAMED_BOX } from './constants'
import { cameraDistance } from './utils'

/** Сцена шоурума: маска, неподвижная камера и временный простой свет. */
@injectable()
export class ShowroomScene implements StageScene {
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR)

  private readonly mask: MaskController

  constructor(@inject(TOKENS.maskController) mask: MaskController, @inject(TOKENS.maskView) maskView: MaskView) {
    this.mask = mask
    this.scene.background = new Color(BACKGROUND_COLOR)
    this.scene.add(maskView.root, ...createLights())
  }

  mount(): void {
    this.mask.mount()
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height
    this.camera.position.set(0, FRAMED_BOX.centerY, cameraDistance(this.camera.aspect))
    this.camera.updateProjectionMatrix()
  }

  destroy(): void {
    this.mask.destroy()
  }
}

const createLights = () => {
  const key = new DirectionalLight('#ffffff', 2.5)
  key.position.set(0.6, 0.9, 1.2)
  return [new HemisphereLight('#ffffff', '#8d8478', 1.6), key]
}
