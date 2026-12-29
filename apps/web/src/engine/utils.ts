import { ShaderChunk } from 'three'
import type { BufferGeometry, Material, Object3D, Skeleton, Texture, TextureSource } from 'three'

import {
  PHONE_SCREEN,
  PHONE_SHADOW,
  PIXEL_RATIO_MAX,
  QUALITY_LEVELS,
  TONE_MAPPING,
  TONE_MAPPING_PLACEHOLDER,
  WHEEL_LINE,
  WHEEL_PAGE,
  WHEEL_PINCH_RATE,
  WHEEL_RATE,
  WHEEL_STEP_MAX,
} from './constants'
import type { FrameLoad, GesturePoint, PhoneModel, QualityStep } from './types'

/**
 * Ставит свою кривую вместо пустой `CustomToneMapping`. Вызывается до первой отрисовки: собранный шейдер уже не
 * изменится. Бросает ошибку, если three.js больше не оставляет места под кривую.
 */
export const installToneMapping = (chunks: { tonemapping_pars_fragment: string } = ShaderChunk): void => {
  const source = chunks.tonemapping_pars_fragment
  if (source.includes(TONE_MAPPING)) return
  if (!source.includes(TONE_MAPPING_PLACEHOLDER)) {
    throw new Error('Cannot install the tone mapping: this version of three.js has no CustomToneMapping placeholder')
  }
  chunks.tonemapping_pars_fragment = source.replace(TONE_MAPPING_PLACEHOLDER, TONE_MAPPING)
}

/** Освобождает всё, что объект и его потомки заняли в памяти видеокарты и браузера. Объект после этого не показывают. */
export const disposeObject = (root: Object3D): void => {
  const resources = new Set<BufferGeometry | Material | Skeleton>()

  root.traverse((node) => {
    const { geometry, material, customDepthMaterial, skeleton } = node as Partial<{
      geometry: BufferGeometry
      material: Material | Material[]
      customDepthMaterial: Material
      skeleton: Skeleton
    }>
    if (geometry) resources.add(geometry)
    if (skeleton) resources.add(skeleton)
    for (const item of [material ?? [], customDepthMaterial ?? []].flat()) resources.add(item)
  })

  disposeTextures([...resources].flatMap((resource) => ('isMaterial' in resource ? texturesOf(resource) : [])))
  for (const resource of resources) resource.dispose()
}

/** Освобождает текстуры вместе с их картинками: `ImageBitmap` держит память, пока его не закроют. */
export const disposeTextures = (textures: Iterable<Texture>): void => {
  const sources = new Set<TextureSource<unknown>>()

  for (const texture of new Set(textures)) {
    sources.add(texture.source)
    texture.dispose()
  }

  // Одну картинку могут делить несколько текстур
  for (const { data } of sources) {
    if (typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap) data.close()
  }
}

const texturesOf = (material: Material): Texture[] => Object.values(material).filter(isTexture)

const isTexture = (value: unknown): value is Texture =>
  typeof value === 'object' && value !== null && 'isTexture' in value

export const distanceBetween = (a: GesturePoint, b: GesturePoint): number => Math.hypot(a.x - b.x, a.y - b.y)

/** Во сколько раз приблизить по событию колеса. Щипок на трекпаде браузер присылает колесом с `ctrlKey`. */
export const wheelFactor = ({ deltaY, deltaMode, ctrlKey }: WheelEvent): number => {
  const pixels = deltaY * [1, WHEEL_LINE, WHEEL_PAGE][deltaMode]
  const step = -pixels * (ctrlKey ? WHEEL_PINCH_RATE : WHEEL_RATE)
  return Math.exp(Math.min(WHEEL_STEP_MAX, Math.max(-WHEEL_STEP_MAX, step)))
}

/** Лестница качества для экрана такой плотности: без ступеней, которые на нём ничего не меняют. */
export const qualitySteps = (pixelRatio: number): readonly QualityStep[] => {
  const steps: QualityStep[] = []
  for (const [level, settings] of QUALITY_LEVELS.entries()) {
    const step = { ...settings, level, pixelRatio: Math.min(settings.pixelRatio, pixelRatio, PIXEL_RATIO_MAX) }
    const last = steps.at(-1)
    if (!last || !isSameQuality(step, last)) steps.push(step)
  }
  return steps
}

const isSameQuality = (a: QualityStep, b: QualityStep): boolean =>
  a.pixelRatio === b.pixelRatio &&
  a.shadowShare === b.shadowShare &&
  a.shadowEvery === b.shadowEvery &&
  a.fps === b.fps &&
  a.isIdleAllowed === b.isIdleAllowed

/** Сколько мс длится такой кадр на телефоне, который работает уже столько секунд. */
export const phoneFrameTime = (
  { script, megapixel, megatriangle, heat }: PhoneModel,
  { pixelRatio, shadowShare, triangles }: FrameLoad,
  seconds: number
): number => {
  const screen = PHONE_SCREEN.width * PHONE_SCREEN.height * pixelRatio ** 2
  const shadow = (PHONE_SHADOW.size * shadowShare) ** 2 * PHONE_SHADOW.pixelCost
  const warmth = heat ? Math.min(1, Math.max(0, (seconds - heat.from) / heat.duration)) * (heat.factor - 1) : 0
  return (script + (megapixel * (screen + shadow) + megatriangle * triangles) / 1e6) * (1 + warmth)
}
