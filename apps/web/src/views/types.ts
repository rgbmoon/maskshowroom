export type Triple = readonly [number, number, number]

/** Габариты модели в её собственных единицах. */
export type Bounds = {
  readonly min: Triple
  readonly max: Triple
}

/** Масштаб и сдвиг, которые ставят модель на лицо. */
export type Placement = {
  readonly scale: number
  readonly position: Triple
}

/** Поправки к посадке: поворот в градусах XYZ до неё, множитель масштаба и сдвиг в миллиметрах поверх неё. */
export type FitCorrection = {
  readonly scale: number
  readonly offset: Triple
  readonly rotation: Triple
}

/** Кадр глазами света: от него зависят место лампы и охват тени. */
export type LightFrame = {
  readonly isPortrait: boolean
  /** Высота кадра у маски, метры. */
  readonly height: number
}

/** Та часть `window`, по которой свет узнаёт телефон. */
export type LightWindow = Pick<Window, 'matchMedia'>
