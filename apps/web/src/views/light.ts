import { inject, injectable } from 'inversify'
import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  SpotLight,
} from 'three'

import type { ShadowLamp, SnapshotLight } from '#src/engine/types'
import { disposeObject } from '#src/engine/utils'
import { TOKENS } from '#src/tokens'

import {
  AMBIENT_INTENSITY,
  FILL_LIGHT,
  KEY_LIGHT,
  KEY_LIGHT_FLOOR_MIN,
  SHADOW,
  SHADOW_ANGLE,
  SHADOW_LAYER,
  SHADOW_MAP_SIZE,
  SHADOW_MAP_SIZE_TOUCH,
  SOFTBOXES,
} from './constants'
import type { LightFrame, Triple } from './types'

/** Свет комнаты. Ноль `root` — точка лица: свет держится маски, на какой бы высоте она ни была. */
@injectable()
export class LightView implements ShadowLamp {
  readonly root = new Group()
  /** Что отражается в лаке: комната и светлые полосы. На экран не попадает, с неё снимают карту отражений. */
  readonly surroundings = new Scene()

  private readonly key = new SpotLight('#ffffff', KEY_LIGHT.intensity, 0, KEY_LIGHT.angle.close, KEY_LIGHT.penumbra, 0)
  private readonly fill = new DirectionalLight('#ffffff', FILL_LIGHT.intensity)
  private readonly ambient = new HemisphereLight('#ffffff', '#ffffff', AMBIENT_INTENSITY)
  private readonly backdrop = new Color()
  private readonly shadowSize: number
  private shadowShare = 1
  private frame: LightFrame | null = null

  constructor(@inject(TOKENS.isTouchDevice) isTouchDevice: boolean) {
    this.shadowSize = isTouchDevice ? SHADOW_MAP_SIZE_TOUCH : SHADOW_MAP_SIZE
    const { shadow } = this.key
    this.key.castShadow = true
    this.sizeShadow(1)
    shadow.camera.near = SHADOW.near
    shadow.camera.far = SHADOW.far
    shadow.bias = SHADOW.bias
    shadow.normalBias = SHADOW.normalBias
    // Вместе с обычными мешами тень бросают и те, которых не видно
    shadow.camera.layers.enable(SHADOW_LAYER)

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
  setFrame(frame: LightFrame): void {
    this.frame = frame
    const { isPortrait, height, fullShare } = frame
    const { position, target } = isPortrait ? KEY_LIGHT.portrait : KEY_LIGHT.wide
    this.aim(position, target)
    this.key.target.position.y -= KEY_LIGHT.targetDrop * fullShare
    this.open(MathUtils.lerp(KEY_LIGHT.angle.close, KEY_LIGHT.angle.full, fullShare), height)
  }

  /** Меняет размер карты тени: доля от полного. Мягкость края на экране остаётся прежней. */
  setShadowShare(share: number): void {
    this.shadowShare = share
    this.sizeShadow(share)
  }

  /** Ставит свет для снимка, пока идёт `draw`, и возвращает как было. Тень на снимке полная. */
  whileLit<T>({ faceHeight, position, target, frameHeight }: SnapshotLight, draw: () => T): T {
    const { frame } = this
    const height = this.root.position.y
    this.root.position.y = faceHeight
    this.aim(position, target)
    this.open(KEY_LIGHT.angle.close, frameHeight)
    this.sizeShadow(1)
    try {
      return draw()
    } finally {
      this.root.position.y = height
      this.sizeShadow(this.shadowShare)
      if (frame) this.setFrame(frame)
    }
  }

  destroy(): void {
    this.root.removeFromParent()
    this.key.dispose()
    this.fill.dispose()
    this.ambient.dispose()
    disposeObject(this.surroundings)
  }

  private aim([x, y, z]: Triple, target: Triple): void {
    this.key.position.set(x, Math.max(KEY_LIGHT_FLOOR_MIN - this.root.position.y, y), z)
    this.key.target.position.fromArray(target)
  }

  /** Радиус размытия считается в точках карты, поэтому уменьшается вместе с ней. */
  private sizeShadow(share: number): void {
    const { shadow } = this.key
    shadow.mapSize.setScalar(this.shadowSize * share)
    shadow.radius = SHADOW.radius * share
  }

  private open(angle: number, frameHeight: number): void {
    this.key.angle = angle
    this.key.shadow.focus = (SHADOW_ANGLE.base + SHADOW_ANGLE.perMeter * frameHeight) / angle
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
