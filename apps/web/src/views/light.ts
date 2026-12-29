import { inject, injectable } from 'inversify'
import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  SpotLight,
} from 'three'

import { disposeObject } from '#src/engine/utils'
import { TOKENS } from '#src/tokens'

import {
  AMBIENT_INTENSITY,
  FILL_LIGHT,
  KEY_LIGHT,
  SHADOW,
  SHADOW_ANGLE,
  SHADOW_MAP_SIZE,
  SHADOW_MAP_SIZE_TOUCH,
  SOFTBOXES,
} from './constants'
import type { LightFrame, LightWindow } from './types'

/** Свет комнаты. Ноль `root` — точка лица: свет держится маски, на какой бы высоте она ни была. */
@injectable()
export class LightView {
  readonly root = new Group()
  /** Что отражается в лаке: комната и светлые полосы. На экран не попадает, с неё снимают карту отражений. */
  readonly surroundings = new Scene()

  private readonly key = new SpotLight('#ffffff', KEY_LIGHT.intensity, 0, KEY_LIGHT.angle, KEY_LIGHT.penumbra, 0)
  private readonly fill = new DirectionalLight('#ffffff', FILL_LIGHT.intensity)
  private readonly ambient = new HemisphereLight('#ffffff', '#ffffff', AMBIENT_INTENSITY)
  private readonly backdrop = new Color()

  constructor(@inject(TOKENS.window) window: LightWindow) {
    const isTouch = window.matchMedia('(pointer: coarse)').matches
    const { shadow } = this.key
    this.key.castShadow = true
    shadow.mapSize.setScalar(isTouch ? SHADOW_MAP_SIZE_TOUCH : SHADOW_MAP_SIZE)
    shadow.camera.near = SHADOW.near
    shadow.camera.far = SHADOW.far
    shadow.radius = SHADOW.radius
    shadow.bias = SHADOW.bias
    shadow.normalBias = SHADOW.normalBias

    this.fill.position.fromArray(FILL_LIGHT.position)
    // Цель лампы — тоже узел сцены: без родителя она осталась бы на полу
    this.root.add(this.key, this.key.target, this.fill, this.fill.target, this.ambient)

    this.surroundings.background = this.backdrop
    this.surroundings.add(...createSoftboxes())
  }

  /** Красит рассеянный свет и комнату в отражениях, `#rrggbb`. */
  setTones(ambient: string, surroundings: string): void {
    this.ambient.color.set(ambient)
    this.ambient.groundColor.set(ambient)
    this.backdrop.set(surroundings)
  }

  /** Ставит лампу под кадр. Карта тени охватывает только видимое: на большем охвате края тени рвутся. */
  setFrame({ isPortrait, height }: LightFrame): void {
    const { position, target } = isPortrait ? KEY_LIGHT.portrait : KEY_LIGHT.wide
    this.key.position.fromArray(position)
    this.key.target.position.fromArray(target)
    this.key.shadow.focus = (SHADOW_ANGLE.base + SHADOW_ANGLE.perMeter * height) / KEY_LIGHT.angle
  }

  destroy(): void {
    this.root.removeFromParent()
    this.key.dispose()
    this.fill.dispose()
    this.ambient.dispose()
    disposeObject(this.surroundings)
  }
}

const createSoftboxes = (): Mesh[] =>
  SOFTBOXES.map(({ brightness, size: [width, height], position }) => {
    const material = new MeshBasicMaterial({ color: new Color().setScalar(brightness), toneMapped: false })
    const softbox = new Mesh(new PlaneGeometry(width, height), material)
    softbox.position.fromArray(position)
    softbox.lookAt(0, 0, 0)
    return softbox
  })
